//! LG1: `local_stars`, the Local galaxy map's read. The arrows must be the
//! stars' own motion: a later read puts each star where its arrow pointed.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");
const SYS: &str = "u:lg1/sys:@sn-sol";

fn adopted() -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "lg1", "seed": "lg1"}),
    );
    assert!(r["type"] != "error", "{r}");
    let r = send(&mut k, json!({"op": "adopt", "import_v3": SOL}));
    assert_eq!(r["type"], "adopted", "{r}");
    k
}

fn v3(v: &Value) -> [f64; 3] {
    serde_json::from_value(v.clone()).unwrap()
}

fn norm(v: [f64; 3]) -> f64 {
    (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt()
}

#[test]
fn a_system_sits_at_the_middle_among_its_own_galaxys_stars() {
    let mut k = adopted();
    let ask = json!({"op": "local_stars", "centre": SYS, "radius_pc": 10.0, "systems": [SYS]});
    let r = send(&mut k, ask.clone());
    assert_eq!(r["type"], "local_stars_read", "{r}");
    let l = &r["local"];
    assert_eq!(l["centre"]["system"], SYS);
    let stars = l["stars"].as_array().unwrap();
    // Near the Sun some 0.05 to 0.1 systems per cubic parsec: a 10 pc ball
    // holds a few hundred, never a handful and never many thousands.
    assert!((100..3_000).contains(&stars.len()), "{}", stars.len());
    // The centre is first, at the middle and at rest against itself.
    let c = &stars[0];
    assert_eq!(c["centre"], true, "{c}");
    assert_eq!(c["system"], SYS, "the slot star says which system it is");
    assert!(norm(v3(&c["xyz_pc"])) < 1e-9);
    assert!(norm(v3(&c["v_kms"])) < 1e-9);
    // The system is placed where its slot star is.
    let placed = &l["systems"][0];
    assert_eq!(placed["star"], c["address"]);
    assert!(norm(v3(&placed["xyz_pc"])) < 1e-9);
    // Every other star is inside the reach, nearest first, and moves at
    // the tens of km/s the disc's stars do against one another.
    let mut last = 0.0;
    let mut fast = 0;
    for s in &stars[1..] {
        let d = s["distance_pc"].as_f64().unwrap();
        assert!(d >= last && d <= 10.0, "{d}");
        last = d;
        let v = norm(v3(&s["v_kms"]));
        assert!(v < 600.0, "{s}");
        if v > 5.0 {
            fast += 1;
        }
    }
    assert!(fast * 2 > stars.len(), "most stars move against the centre");
    assert_eq!(send(&mut k, ask), r, "the same read twice");
}

/// A read finds the stars near its centre, however short its reach: what a
/// wide read holds inside 10 pc, a 10 pc read holds too, but for the few that
/// strayed in from farther cells. It found one in six while the grid was read
/// where it stood as its frame began.
#[test]
fn a_short_read_holds_what_a_wide_one_does() {
    let mut k = adopted();
    let mut near = |r: f64| {
        let l = send(
            &mut k,
            json!({"op": "local_stars", "centre": SYS, "radius_pc": r}),
        );
        let stars = l["local"]["stars"].as_array().unwrap().clone();
        let d = |s: &Value| s["distance_pc"].as_f64().unwrap();
        stars.iter().filter(|s| d(s) <= 10.0).count()
    };
    let (short, wide) = (near(10.0), near(20.0));
    assert!(wide > 100 && short * 100 >= wide * 97, "{short} of {wide}");
}

#[test]
fn a_later_read_puts_each_star_where_its_arrow_pointed() {
    let mut k = adopted();
    let a = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 10.0}),
    );
    let t = a["local"]["t_myr"].as_f64().unwrap();
    // A thousand years on: the axes turn with the centre round the galaxy
    // by about 3e-5 rad in that time, a few 1e-4 pc at this reach.
    let dt = 0.001;
    let b = send(
        &mut k,
        json!({"op": "local_stars", "centre": SYS, "radius_pc": 11.0, "t_myr": t + dt}),
    );
    let later = b["local"]["stars"].as_array().unwrap();
    let km_per_pc_myr = 0.977_792_221_673_0;
    let mut checked = 0;
    for s in a["local"]["stars"].as_array().unwrap() {
        let Some(s2) = later.iter().find(|x| x["address"] == s["address"]) else {
            continue;
        };
        let (p, q, v) = (v3(&s["xyz_pc"]), v3(&s2["xyz_pc"]), v3(&s["v_kms"]));
        let moved = [q[0] - p[0], q[1] - p[1], q[2] - p[2]];
        let said = v.map(|x| x / km_per_pc_myr * dt);
        let miss = norm([moved[0] - said[0], moved[1] - said[1], moved[2] - said[2]]);
        // Absolute: a millionth of a parsec per km/s of error would be 1e-3 pc.
        assert!(
            miss < 1.0e-3,
            "{} moved {moved:?}, arrow {said:?}",
            s["address"]
        );
        checked += 1;
    }
    assert!(checked > 10, "{checked}");
}

#[test]
fn a_system_with_no_slot_says_so_and_a_bad_reach_is_refused() {
    let mut k = adopted();
    let r = send(
        &mut k,
        json!({"op": "local_stars", "radius_pc": 3.0, "systems": ["u:lg1/sys:nowhere"]}),
    );
    assert_eq!(r["type"], "local_stars_read", "{r}");
    assert!(r["local"]["systems"][0]["star"].is_null());
    let bad = send(&mut k, json!({"op": "local_stars", "radius_pc": 500.0}));
    assert_eq!(bad["code"], "bad_request", "{bad}");
}
