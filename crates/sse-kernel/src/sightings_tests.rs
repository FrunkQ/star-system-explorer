//! Real stars as voyage ends (VS3): where they are measured to be, how far
//! apart, how they move, and a ship's time between them on both clocks.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const SOL: &str = "u:near/sys:sol";
const TAU: &str = "u:near/sys:tau-ceti";
const ERI: &str = "u:near/sys:40-eridani";
const LY_PC: f64 = 0.306_601_394;

fn close(a: f64, b: f64, part: f64) -> bool {
    (a / b - 1.0).abs() <= part
}

/// A sheet of one star, as a pack states it. Figures: Gaia DR3, as quoted by
/// Wikipedia.
fn sheet(id: &str, kg: f64, sky: &[(&str, f64, &str)]) -> Value {
    let mut v = json!({
        "body.mass": {"v": kg, "unit": "kg"},
        "body.radius": {"v": 5.6e8, "unit": "m"},
        "star.luminosity": {"v": 1.8e26, "unit": "W"},
        "star.effective_temperature": {"v": 5200.0, "unit": "K"},
        "system.age_gyr": {"v": 5.7, "unit": "Gyr"},
    });
    for (k, x, unit) in sky {
        v[format!("system.sky.{k}")] = json!({"v": x, "unit": unit});
    }
    json!({"bodies": [{"id": id, "name": id, "kind": "star", "host": null, "values": v}]})
}

fn tau() -> Value {
    sheet(
        "tau-ceti",
        1.557e30,
        &[
            ("right_ascension", 26.0170, "deg"),
            ("declination", -15.9375, "deg"),
            ("parallax", 273.8097, "mas"),
            ("creep_east", -1721.728, "mas/yr"),
            ("creep_north", 854.963, "mas/yr"),
            ("receding", -16.68, "km/s"),
        ],
    )
}

fn eri() -> Value {
    sheet(
        "40-eridani-a",
        1.551e30,
        &[
            ("right_ascension", 63.8180, "deg"),
            ("declination", -7.6529, "deg"),
            ("parallax", 199.6080, "mas"),
            ("creep_east", -2240.085, "mas/yr"),
            ("creep_north", -3421.809, "mas/yr"),
            ("receding", -42.47, "km/s"),
        ],
    )
}

fn enter(k: &mut Kernel, system: &str, title: &str, sheet: Option<Value>) -> Value {
    let mut ask = json!({"op": "enter_sheet", "system": system, "title": title,
        "pack": "test.near", "id": title, "apply": true});
    if let Some(s) = sheet {
        ask["sheet"] = s;
    }
    let r = send(k, ask);
    assert_eq!(r["type"], "sheet_entered", "{r}");
    r
}

fn near() -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "near", "seed": "near"}),
    );
    assert!(r["type"] != "error", "{r}");
    k
}

fn plan(k: &mut Kernel, from: &str, to: &str) -> Value {
    let r = send(
        k,
        json!({"op": "plan_voyage", "from": from, "to": to, "ship": "relativistic-probe"}),
    );
    assert_eq!(r["type"], "voyage_planned", "{r}");
    r["voyage"].clone()
}

#[test]
fn real_stars_are_voyage_ends_at_their_real_distances() {
    let mut k = near();
    // A cell of drawn stars before anything real is entered.
    let before = send(&mut k, json!({"op": "star_cell"}));
    enter(&mut k, SOL, "Solar System", None);
    enter(&mut k, TAU, "Tau Ceti", Some(tau()));
    enter(&mut k, ERI, "40 Eridani", Some(eri()));

    for (a, b, ly) in [
        (SOL, TAU, 11.91),
        (SOL, ERI, 16.34),
        (TAU, ERI, 10.08),
        (ERI, SOL, 16.34),
    ] {
        let p = plan(&mut k, a, b);
        let v = &p["voyage"];
        assert!(v.is_object(), "{p}");
        assert_eq!((v["from"].as_str(), v["to"].as_str()), (Some(a), Some(b)));
        let far: f64 = v["distance_pc"].as_f64().unwrap() / LY_PC;
        assert!(
            close(far, ly, 0.005),
            "{a} to {b}: {far} light years, not {ly}"
        );
        // Light takes the distance in years; no ship beats it, and the
        // clock aboard runs slower than the one at home.
        let (home, ship) = (
            v["home_days"].as_f64().unwrap(),
            v["ship_days"].as_f64().unwrap(),
        );
        assert!(home > ly * 365.25 && ship < home, "{home} {ship}");
        let names: Vec<&str> = p["systems"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|s| s["address"] == b)
            .filter_map(|s| s["name"].as_str())
            .collect();
        assert_eq!(names.len(), 1, "{b} is on the map once");
    }

    // The stars drawn there are the ones drawn before, but for the two that
    // stand for the real ones.
    let after = send(&mut k, json!({"op": "star_cell"}));
    let list = |r: &Value| -> Vec<Value> { r["cell"]["systems"].as_array().unwrap().clone() };
    let slots: Vec<String> = [TAU, ERI]
        .iter()
        .map(|s| {
            let r = send(&mut k, json!({"op": "star_slot", "system": s}));
            assert_eq!(r["slot"]["by"], "measured", "{r}");
            r["slot"]["star"].as_str().unwrap().to_string()
        })
        .collect();
    let (b, a) = (list(&before), list(&after));
    assert!(b.len() > 10);
    let mut kept = 0;
    for s in b
        .iter()
        .filter(|s| !slots.iter().any(|x| s["address"] == **x))
    {
        if let Some(now) = a.iter().find(|x| x["address"] == s["address"]) {
            assert_eq!(now["xyz_pc"], s["xyz_pc"]);
            kept += 1;
        }
    }
    assert!(kept + 2 >= b.len() - 2, "{kept} of {}", b.len());
}

#[test]
fn real_stars_are_seen_where_the_sky_has_them() {
    let mut k = near();
    enter(&mut k, SOL, "Solar System", None);
    enter(&mut k, TAU, "Tau Ceti", Some(tau()));
    enter(&mut k, ERI, "40 Eridani", Some(eri()));
    let r = send(
        &mut k,
        json!({"op": "local_stars", "radius_pc": 6.0, "systems": [TAU, ERI]}),
    );
    assert_eq!(r["type"], "local_stars_read", "{r}");
    // Galactic longitude and latitude, and speed against the Sun: SIMBAD's
    // figures for the two stars.
    for (i, (l, b, away)) in [(173.10, -73.44, -16.68), (200.75, -38.05, -42.47)]
        .into_iter()
        .enumerate()
    {
        let s = &r["local"]["systems"][i];
        let n = |k: &str| -> [f64; 3] { serde_json::from_value(s[k].clone()).unwrap() };
        let (p, v) = (n("xyz_pc"), n("v_kms"));
        let d = sse_core::math::sqrt(p[0] * p[0] + p[1] * p[1] + p[2] * p[2]);
        let (sl, sb) = (
            sse_core::math::atan2(p[1], p[0])
                .to_degrees()
                .rem_euclid(360.0),
            sse_core::math::asin(p[2] / d).to_degrees(),
        );
        assert!((sl - l).abs() < 0.1 && (sb - b).abs() < 0.1, "{sl} {sb}");
        let radial = (p[0] * v[0] + p[1] * v[1] + p[2] * v[2]) / d;
        assert!((radial - away).abs() < 0.2, "{radial} km/s, not {away}");
    }
}

#[test]
fn a_sheet_entered_again_keeps_its_star_and_a_half_stated_place_is_refused() {
    let mut k = near();
    enter(&mut k, TAU, "Tau Ceti", Some(tau()));
    let one = send(&mut k, json!({"op": "star_slot", "system": TAU}));
    let r = enter(&mut k, TAU, "Tau Ceti", Some(tau()));
    assert_eq!(
        (r["written"].as_i64(), r["removed"].as_i64()),
        (Some(0), Some(0)),
        "{r}"
    );
    assert_eq!(one, send(&mut k, json!({"op": "star_slot", "system": TAU})));

    let mut half = tau();
    half["bodies"][0]["values"]
        .as_object_mut()
        .unwrap()
        .remove("system.sky.parallax");
    let r = send(
        &mut k,
        json!({"op": "enter_sheet", "system": ERI, "title": "Half", "pack": "test.near",
        "id": "half", "apply": true, "sheet": half}),
    );
    assert_eq!(r["code"], "bad_place", "{r}");
    // Nothing of it was entered, and the campaign's own systems are listed
    // where they stand.
    let r = send(&mut k, json!({"op": "star_cell", "own": true}));
    let own = r["cell"]["own"].as_array().unwrap();
    assert_eq!(own.len(), 1, "{own:?}");
    assert_eq!(
        (own[0]["system"].as_str(), own[0]["name"].as_str()),
        (Some(TAU), Some("Tau Ceti"))
    );
}

/// The whole of it (Alex: "have the hm on its way home before you see it stop, turn and accelerate away"): out from the
/// Sun, broken off half way, and flown on to another real star from the drift.
#[test]
fn a_ship_stops_between_two_real_stars_and_turns_for_a_third() {
    const SHIP: &str = "u:near/construct:courier";
    let day = 86_400.0;
    let mut k = near();
    enter(&mut k, SOL, "The Solar System", None);
    enter(&mut k, TAU, "Tau Ceti", Some(tau()));
    enter(&mut k, ERI, "40 Eridani", Some(eri()));
    let leg_of = |p: &Value| p["voyage"]["legs"][0].clone();
    let commit = |k: &mut Kernel, leg: &Value, from_s: i64| -> i64 {
        let to_s = from_s + (leg["home_days"].as_f64().unwrap() * day).round() as i64;
        let r = send(
            k,
            json!({"op": "commit_flight", "construct": SHIP, "at_s": from_s, "legs": [{
            "from_s": from_s, "to_s": to_s, "mark": "planned",
            "state": {"kind": "between_stars", "leg": leg}}]}),
        );
        assert_eq!(r["type"], "flight_committed", "{r}");
        to_s
    };
    let now = |k: &mut Kernel, at_s: i64| {
        send(
            k,
            json!({"op": "flight_now", "construct": SHIP, "at_s": at_s}),
        )["now"]
            .clone()
    };
    let place = |v: &Value| -> [f64; 3] { serde_json::from_value(v.clone()).unwrap() };
    let apart = |a: [f64; 3], b: [f64; 3]| {
        let d = [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
        sse_core::math::sqrt(d[0] * d[0] + d[1] * d[1] + d[2] * d[2])
    };

    let out = leg_of(&plan(&mut k, TAU, SOL));
    let end = commit(&mut k, &out, 0);
    let mid = end / 2;
    let w = now(&mut k, mid);
    let (here, a, b) = (
        place(&w["at_pc"]),
        place(&out["from_pc"]),
        place(&out["to_pc"]),
    );
    let whole = apart(a, b);
    assert!(
        (apart(here, a) + apart(here, b) - whole).abs() < 1.0e-6,
        "on the line: {w}"
    );
    assert!((apart(here, a) / whole - 0.5).abs() < 0.01, "half way: {w}");

    let r = send(
        &mut k,
        json!({"op": "change_flight", "construct": SHIP, "change": "cancel", "when_s": mid, "at_s": 0}),
    );
    assert!(r["type"] != "error", "{r}");
    let w = now(&mut k, mid);
    assert_eq!(w["stage"], "adrift", "{w}");
    assert_eq!(
        w["words"], "adrift between the stars, on the way from Tau Ceti to The Solar System",
        "{w}"
    );
    let r = send(
        &mut k,
        json!({"op": "plan_voyage", "from": SOL, "to": ERI, "home": SOL, "ship": "relativistic-probe",
        "drift": {"at_pc": w["at_pc"], "v_km_s": w["v_km_s"]}}),
    );
    assert_eq!(r["type"], "voyage_planned", "{r}");
    let on = leg_of(&r["voyage"]);
    assert_eq!(on["to"], ERI, "{r}");
    let end = commit(&mut k, &on, mid);
    let stop = mid + (on["leaves"]["stops"]["home_days"].as_f64().unwrap() * day) as i64;
    let speed = |w: &Value| {
        let v = place(&w["v_km_s"]);
        apart(v, [0.0; 3])
    };
    let (at_stop, before) = (now(&mut k, stop), now(&mut k, mid + 1));
    assert!(
        speed(&at_stop) < 1.0e-3 * speed(&before),
        "it stops: {at_stop}"
    );
    let last = now(&mut k, end - 1);
    assert!(
        apart(place(&last["at_pc"]), place(&on["to_pc"])) < 1.0e-6,
        "{last}"
    );
}
