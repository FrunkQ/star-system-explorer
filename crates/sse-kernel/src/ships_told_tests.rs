//! What each audience is told of ships and orbits: two roles at one table who
//! know different things get different answers from `ships_at` and
//! `orbits_at`, and nothing in either answer says that something was left out.

use crate::sol_tests::{open_sol_with, root, send, SOL};
use crate::Kernel;
use serde_json::{json, Value as J};

pub(crate) const FERRY: &str = "u:home/sys:sol/construct:ferry";
pub(crate) const LURK: &str = "u:home/sys:sol/construct:lurk";
pub(crate) const CREW: &str = "crew";
pub(crate) const SPIES: &str = "spies";

/// The worlds' addresses by name, as this sheet enters them.
pub(crate) fn world(k: &mut Kernel, name: &str) -> String {
    let r = send(k, json!({"op":"resolved_system","system":SOL}));
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .map(|(a, _)| a.clone())
        .unwrap_or_else(|| panic!("no {name}"))
}

fn done(k: &mut Kernel, v: J, kind: &str) -> J {
    let r = send(k, v);
    assert_eq!(r["type"], kind, "{r}");
    r
}

fn now() -> i64 {
    crate::clock::present_s()
}

/// Earth with a ferry known to both roles, docked at a station (`LURK`) that only the spies know of.
pub(crate) fn table() -> (Kernel, String) {
    let views: J = serde_json::from_str(
        &std::fs::read_to_string(
            root().join("packages/shell/src/documents/kestrel.player-data.pack.json"),
        )
        .unwrap(),
    )
    .unwrap();
    let nav: J = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-nav/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = open_sol_with(&[nav, views], &[]);
    let earth = world(&mut k, "Earth");
    assert!(earth.starts_with(SOL));
    let t = now();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t,"edits":[
            {"address":FERRY,"field":"name","value":"Ferry"},
            {"address":FERRY,"field":"construct.mass","value":1.1e5},
            {"address":FERRY,"field":"construct.design","value":{"design":"kittiwake"}},
            {"address":LURK,"field":"name","value":"Lurking Station"},
            {"address":LURK,"field":"construct.mass","value":4.0e6}]}),
        "authored",
    );
    orbit(&mut k, LURK, &earth, t);
    orbit(&mut k, FERRY, &earth, t);
    done(
        &mut k,
        json!({"op":"mount_construct","address":FERRY,"on":LURK,"place":"outside","port":"lock",
            "own_port":"tail","authored":true,"system":SOL,"at_s":t+100,
            "berth":{"at_m":[76.0,0.0,14.0],"x":[0.0,0.0,1.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0]}}),
        "construct_mounted",
    );
    for who in [CREW, SPIES] {
        knows(&mut k, who, &earth, "known");
        knows(&mut k, who, FERRY, "known");
    }
    knows(&mut k, CREW, LURK, "gm_only");
    knows(&mut k, SPIES, LURK, "known");
    (k, earth)
}

pub(crate) fn orbit(k: &mut Kernel, c: &str, around: &str, t: i64) {
    done(
        k,
        json!({"op":"log_flight","construct":c,"at_s":t,"piece":{"from_s":t,"mark":"authored",
            "state":{"kind":"orbit","around":around,"elements":{"a_m":6.778e6,"e":0.0,"epoch_s":t}}}}),
        "flight_logged",
    );
}

pub(crate) fn knows(k: &mut Kernel, who: &str, what: &str, landmark: &str) {
    done(
        k,
        json!({"op":"set_known","audience":who,"address":what,"landmark":landmark,"at_s":now()}),
        "known_set",
    );
}

fn told(k: &mut Kernel, who: &str, t: i64) -> J {
    done(
        k,
        json!({"op":"ships_at","system":SOL,"audience":who,"at_s":t}),
        "ships_are",
    )
}

fn ship<'a>(r: &'a J, c: &str) -> &'a J {
    r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["construct"] == c)
        .unwrap_or_else(|| panic!("no {c}: {r}"))
}

/// The names of what an answer says of each ship, to compare two answers by.
fn keys(v: &J) -> Vec<String> {
    let mut k: Vec<String> = v.as_object().unwrap().keys().cloned().collect();
    k.sort();
    k
}

#[test]
fn a_ship_docked_at_a_secret_station_is_told_as_a_ship_on_that_orbit() {
    let (mut k, earth) = table();
    let t = now() + 500;
    let (gm, crew, spies) = (
        told(&mut k, "gm", t),
        told(&mut k, CREW, t),
        told(&mut k, SPIES, t),
    );
    assert_eq!(ship(&spies, FERRY)["held"]["on"], LURK, "{spies}");
    assert_eq!(spies["ships"].as_array().unwrap().len(), 2);
    let f = ship(&crew, FERRY);
    assert_eq!(crew["ships"].as_array().unwrap().len(), 1, "{crew}");
    assert_eq!(f["kind"], "orbit", "{f}");
    assert_eq!(f["with"], earth.as_str(), "{f}");
    assert_eq!(f["words"], "in orbit around Earth", "{f}");
    // It is truly where the station is.
    assert_eq!(f["near"]["r_m"], ship(&gm, LURK)["near"]["r_m"]);
    assert_eq!(f["r_m"], ship(&gm, FERRY)["r_m"]);
    // Not one byte says a station, a dock or a refusal.
    let w = crew.to_string().to_lowercase();
    for hint in [
        "lurk", "dock", "mount", "held\"", "hidden", "secret", "berth",
    ] {
        assert!(!w.contains(hint), "{hint}: {w}");
    }
    assert_eq!(crew["notes"], json!([]));
    assert_eq!(crew["held_elsewhere"], 0);
    assert_eq!(crew["elsewhere"], json!([]));
    // It looks the same as a ship that really is alone, told to the same crew.
    let before = told(&mut k, CREW, now() + 50);
    let b = ship(&before, FERRY);
    assert_eq!(keys(b), keys(f));
    assert_eq!(keys(&b["near"]), keys(&f["near"]));
}

/// Line let out and the two turning (AT2): the crew is told neither, and those
/// who know only the station get no word that something turns with it.
#[test]
fn two_on_a_line_are_told_only_to_those_who_know_both() {
    let (mut k, earth) = table();
    let t = now();
    done(
        &mut k,
        json!({"op":"line_construct","address":FERRY,"system":SOL,"at_s":t+200,"let_out_m":140.0,"rpm":1.0,"over_s":60.0,
            "ends":{"on":{"mass_kg":1.0,"mass_at_m":[0.0,0.0,0.0],"door_m":[50.0,0.0,0.0],"gyration_m":20.0},
                    "held":{"mass_kg":1.0,"mass_at_m":[0.0,0.0,0.0],"door_m":[-10.0,0.0,0.0],"gyration_m":6.0}},
            "made":{"name":"Aramid fibre","strength_j_kg":2.083e6,"kg_m":10.0}}),
        "line_worked",
    );
    const DOCKERS: &str = "dockers";
    knows(&mut k, DOCKERS, &earth, "known");
    knows(&mut k, DOCKERS, LURK, "known");
    knows(&mut k, DOCKERS, FERRY, "gm_only");
    let lone = told(&mut k, CREW, t + 50);
    for at in [t + 230, t + 2000] {
        let spies = told(&mut k, SPIES, at);
        assert!(ship(&spies, FERRY)["held"]["line"].is_object(), "{spies}");
        let (crew, dockers) = (told(&mut k, CREW, at), told(&mut k, DOCKERS, at));
        for (r, c, other) in [(&crew, FERRY, "lurk"), (&dockers, LURK, "ferry")] {
            assert_eq!(r["ships"].as_array().unwrap().len(), 1, "{r}");
            let s = ship(r, c);
            assert!(s["heading"]["turn"].is_null(), "{s}");
            let w = r.to_string().to_lowercase();
            for hint in [other, "held\"", "line", "berth", "aramid", "port"] {
                assert!(!w.contains(hint), "{hint}: {w}");
            }
        }
        assert_eq!(keys(ship(&crew, FERRY)), keys(ship(&lone, FERRY)));
    }
}

#[test]
fn a_secret_station_filed_under_a_world_they_know_is_as_secret() {
    // The screens file what is put at a world under that world's address.
    let (mut k, earth) = table();
    let (dock, tug) = (format!("{earth}/ship:1"), format!("{earth}/ship:2"));
    let t = now();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t,"edits":[
            {"address":dock,"field":"name","value":"Lurking Dock"},
            {"address":dock,"field":"construct.mass","value":4.0e6},
            {"address":tug,"field":"name","value":"Tug"},
            {"address":tug,"field":"construct.mass","value":1.1e5}]}),
        "authored",
    );
    orbit(&mut k, &dock, &earth, t);
    orbit(&mut k, &tug, &earth, t);
    done(
        &mut k,
        json!({"op":"mount_construct","address":tug,"on":dock,"place":"outside","port":"lock",
            "own_port":"tail","authored":true,"system":SOL,"at_s":t+100,
            "berth":{"at_m":[76.0,0.0,14.0],"x":[0.0,0.0,1.0],"y":[0.0,1.0,0.0],"out":[0.0,0.0,1.0]}}),
        "construct_mounted",
    );
    knows(&mut k, CREW, &tug, "known");
    knows(&mut k, CREW, &dock, "gm_only");
    let crew = told(&mut k, CREW, t + 500);
    assert_eq!(ship(&crew, &tug)["words"], "in orbit around Earth");
    assert!(ship(&crew, &tug)["held"].is_null());
    assert!(!crew.to_string().contains("ship:1"), "{crew}");
}

#[test]
fn a_ship_at_a_secret_world_is_told_by_what_is_known_round_it() {
    let (mut k, earth) = table();
    let t = now() + 50; // Before it docked.
    knows(&mut k, CREW, &earth, "gm_only");
    let crew = told(&mut k, CREW, t);
    let f = ship(&crew, FERRY);
    assert_eq!(f["with"], "star", "{f}");
    assert_eq!(f["words"], "in orbit around the star", "{f}");
    assert_eq!(f["near"]["r_m"], f["r_m"], "{f}");
    let w = crew.to_string();
    assert!(!w.contains("Earth") && !w.contains(&earth), "{w}");
}

/// One hopping between two bases there says nothing of the places, the way over or that it hops at all.
#[test]
fn a_ship_hopping_on_a_secret_world_is_told_by_what_is_known_round_it() {
    let (mut k, earth) = table();
    let mars = world(&mut k, "Mars");
    let (hopper, t) = ("u:home/sys:sol/construct:hopper", now());
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t,"edits":[
            {"address":hopper,"field":"name","value":"Hopper"},
            {"address":hopper,"field":"construct.mass","value":1.1e5}]}),
        "authored",
    );
    done(
        &mut k,
        json!({"op":"log_flight","construct":hopper,"at_s":t,"piece":{"from_s":t,"to_s":t+600,"mark":"authored",
            "state":{"kind":"hop","body":mars,"lat_deg":1.0,"lon_deg":2.0,"to_lat_deg":1.0,"to_lon_deg":5.0,
                "path":[[0,0,0],[300,0.5,9000],[600,1,0]]}}}),
        "flight_logged",
    );
    for who in [CREW, SPIES] {
        knows(&mut k, who, hopper, "known");
    }
    knows(&mut k, CREW, &mars, "gm_only");
    knows(&mut k, SPIES, &mars, "known");
    let spies = told(&mut k, SPIES, t + 300);
    assert_eq!(ship(&spies, hopper)["kind"], "hop", "{spies}");
    assert_eq!(ship(&spies, hopper)["hop"]["height_m"], 9000.0, "{spies}");
    let crew = told(&mut k, CREW, t + 300);
    let f = ship(&crew, hopper);
    assert_eq!(f["kind"], "orbit", "{f}");
    assert_eq!(f["with"], "star", "{f}");
    let w = crew.to_string();
    for secret in [
        "Mars",
        mars.as_str(),
        "hop\"",
        "hopping",
        "lat_deg",
        "progress",
    ] {
        assert!(!w.contains(secret), "{secret}: {w}");
    }
    assert_eq!(ship(&crew, FERRY)["with"], earth.as_str(), "{crew}");
}

/// What they know is read as of now, as their screen's own scene is, whatever date they look at.
#[test]
fn a_look_back_is_told_by_what_is_known_today() {
    let (mut k, earth) = table();
    let t = now() + 200;
    // Today's word, written well after the moment looked at.
    let later = |k: &mut Kernel, what: &str, landmark: &str, on: i64| {
        done(
            k,
            json!({"op":"set_known","audience":CREW,"address":what,"landmark":landmark,"at_s":on}),
            "known_set",
        );
    };
    assert_eq!(ship(&told(&mut k, CREW, t), FERRY)["kind"], "orbit");
    later(&mut k, LURK, "known", t + 5000);
    let crew = told(&mut k, CREW, t);
    assert_eq!(ship(&crew, FERRY)["with"], LURK, "{crew}");
    later(&mut k, LURK, "gm_only", t + 6000);
    later(&mut k, &earth, "gm_only", t + 6000);
    let crew = told(&mut k, CREW, t).to_string();
    for secret in [LURK, "Lurking", "Earth", &earth] {
        assert!(!crew.contains(secret), "{secret}: {crew}");
    }
    let orbits = done(
        &mut k,
        json!({"op":"orbits_at","system":SOL,"audience":CREW,"at_s":[t]}),
        "orbits_placed",
    );
    assert!(
        !orbits.to_string().contains(&format!("\"{earth}\"")),
        "{orbits}"
    );
}

/// DS1: one broken up is told by the second it broke, and that second's words are told as any craft's are.
#[test]
fn a_ship_broken_up_at_a_secret_world_is_told_by_what_is_known_round_it() {
    let (mut k, earth) = table();
    let t = now() + 50; // Before it docked, which it was still down to do.
    knows(&mut k, CREW, &earth, "gm_only");
    done(
        &mut k,
        json!({"op":"keep_design","at_s":now(),"design":{"format":"sse.design/1","id":"hauler","name":"Hauler",
            "made":{"build":{"name":"Hauler","fuels":["hydrogen-oxygen"],"parts":[
                {"key":"engine","part":"engine-rl10a-3"},
                {"key":"tank","part":"tank-4m","on":"engine","place":"front"},
                {"key":"cabin","part":"habitat-4m","on":"tank","place":"front"}]}}}}),
        "design_kept",
    );
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":now(),"edits":[
            {"address":FERRY,"field":"construct.design","value":{"design":"hauler"}}]}),
        "authored",
    );
    done(
        &mut k,
        json!({"op":"destroy_craft","address":FERRY,"cause":"self_destruct","told":true,"system":SOL,"at_s":t,
            "at_m":{"engine":[-9.0,0.0,0.0],"tank":[-4.0,0.0,0.0],"cabin":[6.0,0.0,0.0]}}),
        "craft_broken",
    );
    let crew = told(&mut k, CREW, t + 200);
    let f = ship(&crew, FERRY);
    assert_eq!(f["broken"]["told"], true, "{f}");
    assert_eq!(f["with"], "star", "{f}");
    assert_eq!(f["words"], "in orbit around the star", "{f}");
    let w = crew.to_string();
    for secret in ["Earth", &earth, LURK, "Lurking"] {
        assert!(!w.contains(secret), "{secret}: {w}");
    }
    let spies = told(&mut k, SPIES, t + 200);
    assert_eq!(ship(&spies, FERRY)["with"], earth.as_str(), "{spies}");
}

/// Between the stars a craft is told by the one beside it, and only to those who know that one.
#[test]
fn one_let_go_from_a_secret_ship_between_the_stars_is_told_on_its_own() {
    let (mut k, _) = table();
    let t = now();
    done(
        &mut k,
        json!({"op":"log_flight","construct":LURK,"at_s":t+150,"piece":{"from_s":t+150,"mark":"authored",
            "state":{"kind":"adrift","at_pc":[1.0,2.0,3.0],"v_km_s":[0.0,1.0e5,0.0],"epoch_s":t+150}}}),
        "flight_logged",
    );
    done(
        &mut k,
        json!({"op":"point_construct","address":LURK,"system":SOL,"at_s":t+155,
            "heading":{"of":"sky","x":[0.0,1.0,0.0],"y":[0.0,0.0,1.0]}}),
        "construct_pointed",
    );
    let out = |r: &J, c: &str| {
        r["elsewhere"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["construct"] == c)
            .unwrap_or_else(|| panic!("no {c}: {r}"))
            .clone()
    };
    let check = |k: &mut Kernel, t: i64| {
        let (spies, crew) = (told(k, SPIES, t), told(k, CREW, t));
        assert_eq!(out(&spies, FERRY)["near"]["with"], LURK, "{spies}");
        assert_eq!(out(&spies, LURK)["near"]["with"], LURK, "{spies}");
        let f = out(&crew, FERRY);
        assert_eq!(f["near"]["with"], FERRY, "{f}");
        assert_eq!(f["near"]["r_m"], json!([0.0, 0.0, 0.0]), "{f}");
        let w = crew.to_string();
        assert!(!w.contains(LURK) && !w.contains("Lurking"), "{w}");
        out(&spies, FERRY)
    };
    let held = check(&mut k, t + 160);
    assert_eq!(held["held"]["on"], LURK, "{held}");
    done(
        &mut k,
        json!({"op":"release_construct","address":FERRY,"push_m_s":0.0,"system":SOL,"at_s":t+200}),
        "construct_released",
    );
    let free = check(&mut k, t + 230);
    assert_eq!(free["held"], J::Null, "{free}");
    let r: [f64; 3] = serde_json::from_value(free["near"]["r_m"].clone()).unwrap();
    assert!(
        (r.iter().map(|x| x * x).sum::<f64>().sqrt() - (76.0_f64 * 76.0 + 14.0 * 14.0).sqrt())
            .abs()
            < 1e-6,
        "{free}"
    );
}

#[test]
fn orbits_are_told_only_to_those_who_know_them() {
    let (mut k, earth) = table();
    let mars = world(&mut k, "Mars");
    knows(&mut k, CREW, &mars, "gm_only");
    let t = now();
    let ask = |k: &mut Kernel, who: Option<&str>| {
        let mut q = json!({"op":"orbits_at","system":SOL,"at_s":[t]});
        if let Some(w) = who {
            q["audience"] = w.into();
        }
        done(k, q, "orbits_placed")["bodies"]
            .as_array()
            .unwrap()
            .clone()
    };
    let (gm, crew) = (ask(&mut k, None), ask(&mut k, Some(CREW)));
    let place = |v: &[J], a: &str| v.iter().find(|b| b["address"] == a).cloned();
    let (g, c) = (place(&gm, &earth).unwrap(), place(&crew, &earth).unwrap());
    // Worked out from what they know, it is the same place to well within the world's own width.
    let off = (0..3)
        .map(|i| {
            let d = g["at"][0]["r_m"][i].as_f64().unwrap() - c["at"][0]["r_m"][i].as_f64().unwrap();
            d * d
        })
        .sum::<f64>()
        .sqrt();
    assert!(off < 6.0e6, "{off} m");
    assert!(place(&gm, &mars).is_some());
    assert!(
        !serde_json::to_string(&crew).unwrap().contains(&mars),
        "a world they have not been shown is not named"
    );
    // A world only heard of (its orbit not known) is left out with no word of it.
    assert!(crew.iter().all(|b| b["placed"] == true), "{crew:?}");
    assert!(crew.len() < gm.len());
}

#[test]
fn a_known_ships_look_reaches_those_who_know_it_and_no_one_else() {
    let (mut k, _) = table();
    let look = |k: &mut Kernel, who: &str| {
        let r = done(
            k,
            json!({"op":"scene","audience":who,"scope":SOL,"at_s":now()}),
            "scene",
        );
        r["scene"]["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["address"] == FERRY)
            .and_then(|s| {
                s["facts"]
                    .as_array()?
                    .iter()
                    .find(|f| f["field"] == "construct.design")
                    .cloned()
            })
    };
    assert_eq!(
        look(&mut k, CREW).expect("known")["value"]["design"],
        "kittiwake"
    );
    knows(&mut k, CREW, FERRY, "heard_of");
    assert!(look(&mut k, CREW).is_none_or(|f| f["value"].is_null()));
    // It is still heard of, and so still a mark in its place.
    assert_eq!(told(&mut k, CREW, now())["ships"][0]["construct"], FERRY);
}
