//! `plan_hop` served: a reused lander on the surveyed Moon.
use crate::hop::{clear_of, nearest};
use serde_json::{json, Value};
use sse_nav::ascent::AirAt;
use sse_nav::hop::{hop, HopPack, Hopper, Over, Rules};

fn send(k: &mut crate::Kernel, q: Value) -> Value {
    serde_json::to_value(k.handle(serde_json::from_value(q).unwrap())).unwrap()
}

fn ask(more: Value) -> Value {
    let mut q = json!({"op": "plan_hop", "fixture": "Moon", "quick": true, "lat_deg": 0.7, "lon_deg": 23.5, "craft": "moon-lander"});
    for (k, v) in more.as_object().unwrap() {
        q[k] = v.clone();
    }
    q
}

/// A degree east, on what it says to put in and no more: it lands there with its tenth left.
#[test]
fn plan_hop_goes_where_it_is_told_on_what_it_says_to_put_in() {
    let mut k = crate::Kernel::new();
    let to = json!({"to_lat_deg": 0.7, "to_lon_deg": 24.5, "cargo_kg": 1000.0});
    let r = send(&mut k, ask(to.clone()));
    assert_eq!(r["type"], "hop_planned", "{r}");
    let h = &r["hop"];
    let num = |v: &Value| v.as_f64().unwrap();
    // 1737.4 km round by one degree, and by the cosine of its latitude.
    assert!(
        (num(&h["distance_km"]) - 30.32).abs() < 0.05,
        "{}",
        h["distance_km"]
    );
    assert!((num(&h["heading_deg"]) - 90.0).abs() < 0.02);
    assert_eq!(h["hop"]["outcome"]["result"], "landed");
    assert_eq!(num(&h["craft"]["mass_kg"]), 16_000.0);
    let put_in = num(&h["fill"]["put_in_kg"]);
    let mut again = ask(to);
    again["propellant_kg"] = put_in.into();
    let r = send(&mut k, again);
    let o = &r["hop"]["hop"]["outcome"];
    assert_eq!(o["result"], "landed", "{o}");
    let left = num(&o["propellant_left_kg"]) / put_in;
    assert!((left - 0.1).abs() < 0.01, "{left}");
    // Nothing in the answer but places by number: no base or hazard is named.
    assert!(r["hop"]["to"].get("name").is_none());
}

#[test]
fn plan_hop_says_how_far_and_refuses_nonsense() {
    let mut k = crate::Kernel::new();
    let r = send(&mut k, ask(json!({"propellant_kg": 2050.0})));
    let km = r["hop"]["reach"]["distance_km"].as_f64().unwrap();
    assert!((km - 57.0).abs() < 4.0, "{r}");
    assert!(r["hop"].get("hop").is_none());
    for bad in [
        json!({"to_lat_deg": 1.0}),
        json!({"to_lat_deg": 91.0, "to_lon_deg": 0.0}),
        json!({"cargo_kg": -1.0}),
        json!({"reserve": 1.0}),
        json!({"craft": "no-such-craft"}),
    ] {
        let r = send(&mut k, ask(bad.clone()));
        assert_eq!(r["type"], "error", "{bad}");
    }
    let r = send(&mut k, ask(json!({"fixture": "Jupiter"})));
    assert_eq!(r["code"], "no_ground", "{r}");
}

/// Out with a load, back with another: what it says to put in brings it home with its tenth, and each trip is flown.
#[test]
fn plan_hop_says_if_it_can_get_back() {
    let mut k = crate::Kernel::new();
    let num = |v: &Value| v.as_f64().unwrap();
    let there =
        json!({"to_lat_deg": 0.7, "to_lon_deg": 24.5, "cargo_kg": 1000.0, "back_cargo_kg": 200.0});
    let r = send(&mut k, ask(there.clone()));
    let h = &r["hop"];
    assert!(h.get("fill").is_none(), "{r}");
    let put_in = num(&h["fill_back"]["put_in_kg"]);
    let mut again = ask(there.clone());
    again["propellant_kg"] = put_in.into();
    let r = send(&mut k, again);
    let (h, b) = (&r["hop"], &r["hop"]["back"]);
    assert_eq!(b["verdict"], h["verdict"], "{b}");
    let o = &b["hop"]["outcome"];
    assert_eq!(o["result"], "landed", "{o}");
    let left = num(&o["propellant_left_kg"]) / put_in;
    assert!((left - 0.1).abs() < 0.01, "{left}");
    // It sets out for home on what the way there left, the other way about, with the other load.
    let spare = num(&h["hop"]["outcome"]["propellant_left_kg"]);
    assert!((num(&b["propellant_kg"]) - spare).abs() < 1e-6);
    assert!((num(&b["heading_deg"]) - 270.0).abs() < 0.02);
    let mass = |x: &Value| num(&x["hop"]["telemetry"][0]["mass_kg"]);
    assert!(
        (mass(b) - (15_000.0 - 8200.0 + 200.0 + spare)).abs() < 1.0,
        "{}",
        mass(b)
    );
    let (out, home) = (&h["leg"]["state"], &b["leg"]["state"]);
    assert_eq!(out["to_lon_deg"], home["lon_deg"]);
    assert_eq!(out["lon_deg"], home["to_lon_deg"]);
    let ends = |x: &Value| {
        let p = x["path"].as_array().unwrap();
        (num(&p[0][2]), num(&p[p.len() - 1][2]))
    };
    assert!((ends(out).0 - ends(home).1).abs() < 5.0 && (ends(out).1 - ends(home).0).abs() < 5.0);
    // Half of that takes it there and strands it: it says so.
    let mut half = ask(there);
    half["propellant_kg"] = (0.55 * put_in).into();
    let r = send(&mut k, half);
    assert_eq!(r["hop"]["hop"]["outcome"]["result"], "landed", "{r}");
    assert_ne!(
        r["hop"]["back"]["hop"]["outcome"]["result"], "landed",
        "{r}"
    );
    assert!(r["hop"]["back"].get("leg").is_none());
    let r = send(&mut k, ask(json!({"back_cargo_kg": 0.0})));
    let km = |x: &str| num(&r["hop"][x]["distance_km"]);
    assert!(
        km("reach_back") > 0.1 * km("reach") && km("reach_back") < 0.5 * km("reach"),
        "{r}"
    );
    let r = send(&mut k, ask(json!({"back_cargo_kg": -1.0})));
    assert_eq!(r["code"], "bad_request");
}

/// A ridge halfway stands higher than the cheapest path passes: it goes over more steeply, and pays for it.
#[test]
fn plan_hop_goes_over_a_ridge() {
    let nav = sse_nav::settings();
    let lander = nav.descent.landers["moon-lander"].clone();
    let craft = Hopper {
        lander,
        burn: vec![],
        land: vec![],
        least_thrust: None,
    };
    let bare = |_: f64| AirAt::default();
    let over = Over {
        name: "Moon".into(),
        radius_m: 1_737_400.0,
        gravity_m_s2: 1.62,
        from_m: 0.0,
        to_m: 0.0,
        arms: None,
        spin_m_s: 0.0,
        air: &bare,
        sutton_graves_k: 1.7e-4,
    };
    let fly = |how: &HopPack| {
        let r = Rules {
            hop: how,
            ascent: &nav.ascent,
            descent: &nav.descent,
        };
        Ok(hop(r, &over, &craft, None, 40_000.0).unwrap())
    };
    let plain = fly(&nav.hop).unwrap();
    let ridge = [(5.0, 0.0), (20.0, 12_000.0), (35.0, 0.0)];
    let (clear, km, _) = nearest(&plain.telemetry, &ridge).unwrap();
    assert!(clear < 0.0 && km == 20.0, "{clear}");
    let (_, out, low) = clear_of(&nav.hop, &ridge, &fly).ok().unwrap();
    assert_eq!(out.outcome.result, "landed");
    assert!(low.unwrap().0 >= nav.hop.clear_m, "{low:?}");
    assert!(out.outcome.propellant_used_kg > plain.outcome.propellant_used_kg);
    // Too high to go over at all: it says how it stands, and does not pretend.
    let wall = [(20.0, 900_000.0)];
    let (_, _, low) = clear_of(&nav.hop, &wall, &fly).ok().unwrap();
    assert!(low.unwrap().0 < 0.0);
}

/// Put on the calendar, a hop takes the ship from the one place to the other, with its fuel; cancelled in mid air it
/// still comes down, and what it burned stays burned.
/// A booster let go 70 km out over the Gulf comes back to a tower's arms, and the way it flew is ready for its log.
#[test]
fn plan_hop_brings_a_booster_home_to_arms() {
    let mut k = crate::Kernel::new();
    let text = include_str!("../../../tests/launch/starship-flight-16.json");
    let doc: Value = serde_json::from_str(text).unwrap();
    let b = &doc["booster"];
    let mut q = json!({"op": "plan_hop", "fixture": "Earth", "quick": true, "lat_deg": 26.0, "lon_deg": -96.46,
        "to_lat_deg": 26.0, "to_lon_deg": -97.16, "craft": b, "burn": b["burn"], "land": b["land"],
        "least_thrust": b["least_thrust"], "arms": doc["arms"], "propellant_kg": 4.2e5,
        "start": {"altitude_m": 51000.0, "level_m_s": -1700.0, "vertical_m_s": 900.0, "pitch_deg": 145.0, "wait_s": 5.0}});
    let r = send(&mut k, q.clone());
    let h = &r["hop"];
    assert_eq!(
        h["verdict"], "caught",
        "{} {}",
        r["message"], h["hop"]["outcome"]
    );
    // Nothing is said of ground it never stands on.
    let kinds: Vec<_> = h["hazards"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| &x["kind"])
        .collect();
    assert!(
        !kinds.iter().any(|x| *x == "slope" || *x == "roughness"),
        "{kinds:?}"
    );
    assert!(
        h["fill"]["put_in_kg"].as_f64().unwrap() < 4.2e5,
        "{}",
        h["fill"]
    );
    // The path kept starts high and on the move away, and ends as high as it hangs.
    let path = h["leg"]["state"]["path"].as_array().unwrap();
    let (first, last) = (&path[0], &path[path.len() - 1]);
    let ground = |x: &str| h[x]["height_m"].as_f64().unwrap();
    assert!((first[2].as_f64().unwrap() - ground("from") - 51000.0).abs() < 1.0);
    assert!((last[2].as_f64().unwrap() - ground("to") - 34.4).abs() < 1.0);
    assert!(
        path.iter().any(|x| x[1].as_f64().unwrap() < -0.1),
        "{path:?}"
    );
    // Asked to be there at a set time, it is, by a lower way.
    let high = &h["hop"]["outcome"]["highest_m"];
    q["start"]["takes_s"] = json!(260.0);
    let timed = send(&mut k, q.clone())["hop"]["hop"]["outcome"].clone();
    assert_eq!(timed["result"], "caught", "{timed}");
    assert!((timed["duration_s"].as_f64().unwrap() - 260.0).abs() < 0.3);
    assert!(timed["highest_m"].as_f64() < high.as_f64(), "{timed}");
    q["arms"]["fitting_m"] = json!(200.0);
    assert_eq!(send(&mut k, q)["code"], "bad_request");
}

/// The way home kept for Flight 16's booster (`scripts/spaceflight/starship-16-booster-home.json`, which its log is
/// written from) is the one the app works out over the real Earth, on SpaceX's own timetable.
#[test]
fn flight_16s_booster_flies_home_as_its_log_says() {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let file = root.join("scripts/spaceflight/starship-16-booster-home.json");
    let read = |p: &std::path::Path| -> Value {
        serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
    };
    let doc = read(&root.join("tests/launch/starship-flight-16.json"));
    let mut kept = read(&file);
    let b = &doc["booster"];
    let mut q = json!({"op": "plan_hop", "system": crate::sol_tests::SOL, "body": "u:home/sys:sol/body:earth", "quick": true,
        "craft": b, "burn": b["burn"], "land": b["land"], "least_thrust": b["least_thrust"], "arms": doc["arms"]});
    for (k, v) in kept["ask"].as_object().unwrap() {
        q[k] = v.clone();
    }
    let mut k = crate::sol_tests::open_sol(&[]);
    let r = send(&mut k, q);
    let h = &r["hop"];
    assert_eq!(
        h["verdict"], "caught",
        "{} {}",
        r["message"], h["hop"]["outcome"]
    );
    let took = h["hop"]["outcome"]["duration_s"].as_f64().unwrap();
    assert!((took - 249.0).abs() < 0.3, "{took}");
    println!("{}", h["hop"]["outcome"]);
    let mut leg = h["leg"].clone();
    if std::env::var_os("SSE_WRITE").is_some() {
        for x in leg["state"]["path"].as_array_mut().unwrap() {
            for (v, by) in x.as_array_mut().unwrap().iter_mut().zip([100.0, 1e6, 10.0]) {
                *v = json!((v.as_f64().unwrap() * by).round() / by);
            }
        }
        kept["leg"] = leg.clone();
        let text = serde_json::to_string_pretty(&kept).unwrap() + "\n";
        std::fs::write(&file, text).unwrap();
    }
    let (new, old) = (&leg["state"]["path"], &kept["leg"]["state"]["path"]);
    let (new, old) = (new.as_array().unwrap(), old.as_array().unwrap());
    assert_eq!(new.len(), old.len(), "the flight has changed: SSE_WRITE=1");
    for (n, o) in new.iter().zip(old) {
        for (i, by) in [0.1, 1e-4, 5.0].iter().enumerate() {
            let (a, b) = (n[i].as_f64().unwrap(), o[i].as_f64().unwrap());
            assert!((a - b).abs() <= *by, "{n} against {o}: SSE_WRITE=1");
        }
    }
}

#[test]
fn a_hop_goes_in_the_flight_log() {
    let mut k = crate::Kernel::new();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let pack = |n: &str| -> Value {
        let text = std::fs::read_to_string(root.join(format!("packs/{n}/pack.json"))).unwrap();
        serde_json::from_str(&text).unwrap()
    };
    let r = send(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("base-nav"), pack("base-manifest"), pack("base-physics")]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "sol", "seed": "hop"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let h = send(&mut k, ask(json!({"to_lat_deg": 0.7, "to_lon_deg": 24.5})))["hop"].clone();
    let (mut state, long) = (
        h["leg"]["state"].clone(),
        h["leg"]["duration_s"].as_i64().unwrap(),
    );
    // The fixture system places planets; the log minds only that it is one world.
    state["body"] = "Mars".into();
    state["to_place"] = "u:sol/Mars/feature:@depot".into();
    let (ship, t0) = ("u:sol/construct:hopper", 63_115_200_000_i64);
    let left = h["hop"]["outcome"]["propellant_left_kg"].as_f64().unwrap();
    let leg = json!({"from_s": t0, "to_s": t0 + long, "mark": "planned", "state": state, "tanks": {"fuel.propellant": left}});
    let r = send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [leg.clone()], "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    assert_eq!(r["flight"]["arrive_s"], t0 + long, "{r}");
    assert_eq!(r["flight"]["legs"][0]["course"], "hop");
    let now = |k: &mut crate::Kernel, t: i64| {
        let r = send(
            k,
            json!({"op": "flight_now", "construct": ship, "at_s": t, "fixture": "sol"}),
        );
        assert_eq!(r["type"], "flight_now_is", "{r}");
        r["now"]["stage"].as_str().unwrap().to_string()
    };
    let half = t0 + long / 2;
    assert_eq!(now(&mut k, half), "hopping");
    assert_eq!(now(&mut k, t0 + long + 5), "landed");
    // Halfway in time it is about halfway along, and near its highest.
    let r = send(
        &mut k,
        json!({"op": "ships_at", "at_s": half, "fixture": "sol"}),
    );
    let at = &r["ships"][0]["hop"];
    let num = |v: &Value| v.as_f64().unwrap();
    assert!(
        (num(&at["lon_deg"]) - 24.0).abs() < 0.1 && (num(&at["lat_deg"]) - 0.7).abs() < 0.01,
        "{r}"
    );
    assert!(
        num(&at["height_m"]) > 0.8 * num(&h["hop"]["outcome"]["highest_m"]),
        "{r}"
    );
    let kept = |k: &crate::Kernel| {
        let at = sse_chronicle::UniverseTime::seconds(t0 + long + 5);
        let c: sse_core::address::Address = ship.parse().unwrap();
        k.universe
            .as_ref()
            .unwrap()
            .record
            .state_at(at)
            .get(&c, "fuel.propellant")
            .cloned()
    };
    let burned = kept(&k);
    assert_eq!(burned, Some(sse_core::cbor::Value::Float(left)));
    let r = send(
        &mut k,
        json!({"op": "change_flight", "construct": ship, "change": "cancel", "when_s": half, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["result"]["withdrawn"], 0, "{r}");
    assert_eq!(now(&mut k, t0 + long + 5), "landed");
    assert_eq!(kept(&k), burned);
    let mut bad = leg;
    bad.as_object_mut().unwrap().remove("to_s");
    let r = send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [bad], "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "error");
}

/// Undone, a hop leaves the ship standing where it was, whether it had set out yet or not.
#[test]
fn a_hop_put_back_stands_where_it_was() {
    let mut k = crate::Kernel::new();
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let pack = |n: &str| -> Value {
        let text = std::fs::read_to_string(root.join(format!("packs/{n}/pack.json"))).unwrap();
        serde_json::from_str(&text).unwrap()
    };
    let packs = [
        pack("base-nav"),
        pack("base-manifest"),
        pack("base-physics"),
    ];
    let r = send(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "sol", "seed": "back"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let (ship, t0) = ("u:sol/construct:hopper", 63_115_200_000_i64);
    let stood = |k: &mut crate::Kernel, t: i64| {
        let r = send(k, json!({"op": "ships_at", "at_s": t, "fixture": "sol"}));
        r["ships"][0]["ground"]["lon_deg"].as_f64()
    };
    let to = json!({"kind": "landed", "body": "Mars", "lat_deg": 1.0, "lon_deg": 2.0});
    let hop = |from: i64, a: f64, b: f64| {
        let path = json!([[0, 0, 0], [300, 0.5, 9000], [600, 1, 0]]);
        json!({"from_s": from, "to_s": from + 600, "mark": "planned", "state": {"kind": "hop", "body": "Mars",
            "lat_deg": 1.0, "lon_deg": a, "to_lat_deg": 1.0, "to_lon_deg": b, "path": path}})
    };
    for (moved, when) in [(0, 0), (-500, 0), (0, 300), (-500, 300), (0, 900)] {
        let mut ask = json!({"op": "change_flight", "construct": ship, "change": "move", "to": to, "when_s": t0 + moved, "at_s": 0, "fixture": "sol"});
        if k.universe.as_ref().unwrap().record.events().is_empty() {
            let r = send(
                &mut k,
                json!({"op": "log_flight", "construct": ship, "at_s": 0, "name": "Hopper"}),
            );
            assert_ne!(r["type"], "error", "{r}");
        }
        let r = send(&mut k, ask.clone());
        assert_ne!(r["type"], "error", "{r}");
        assert_eq!(stood(&mut k, t0), Some(2.0), "moved there {moved}");
        let legs = [hop(t0, 2.0, 5.0), hop(t0 + 4000, 5.0, 2.0)];
        let r = send(
            &mut k,
            json!({"op": "commit_flight", "construct": ship, "legs": legs, "at_s": 0, "fixture": "sol"}),
        );
        assert_eq!(r["type"], "flight_committed", "{r}");
        assert_eq!(stood(&mut k, t0 + 700), Some(5.0));
        assert_eq!(stood(&mut k, t0 + 5000), Some(2.0));
        ask["change"] = "put_back".into();
        ask["when_s"] = (t0 + when).into();
        ask.as_object_mut().unwrap().remove("to");
        let r = send(&mut k, ask);
        assert_ne!(r["type"], "error", "{r}");
        for t in [0, 1, 700, 5000] {
            assert_eq!(
                stood(&mut k, t0 + t),
                Some(2.0),
                "moved {moved}, put back at {when}, seen at {t}"
            );
        }
    }
}

/// HA1: what a flight over the real Earth meets high up is what was measured there (US Standard Atmosphere 1976: 1172 Pa
/// at 30 km and 58.9 at 52.4), under its own star and gases. Over Mars it thins faster than air as warm as the ground would.
#[test]
fn a_flight_meets_the_air_measured_high_up() {
    let k = crate::sol_tests::open_sol(&[]);
    let system = crate::sol_tests::SOL.parse().unwrap();
    let u = k.universe.as_ref().unwrap();
    let presses = |body: &str, z_m: &[f64]| -> Vec<f64> {
        let from = crate::survey::From::System {
            ch: &u.chronicle,
            seed: &u.seed,
            system: &system,
            body,
            at_s: None,
            run: None,
        };
        let (_, b, _, sv, _, _) = crate::survey::surveyed(from, None, true).ok().unwrap();
        let star = crate::life::star_teff_of(&b, &sv.atlas);
        let air = crate::ascent::air_over(&sv, sv.atlas.layers().unwrap(), star);
        z_m.iter().map(|z| air(*z).pressure_pa).collect()
    };
    let earth = presses("u:home/sys:sol/body:earth", &[30000.0, 52400.0]);
    for (pa, seen) in earth.iter().zip([1172.0, 58.9]) {
        assert!(
            (pa / seen - 1.0).abs() < 0.15,
            "{pa:.1} Pa, measured {seen}"
        );
    }
    let mars = presses("u:home/sys:sol/body:mars", &[0.0, 52400.0]);
    assert!((150.0..350.0).contains(&(mars[0] / mars[1])), "{mars:?}");
}
