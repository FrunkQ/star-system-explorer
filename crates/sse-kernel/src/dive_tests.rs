//! `plan_dive` (DV1): real craft over real worlds.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, world: &str, bar: f64, design: &str, more: J) -> J {
    let mut v = json!({"op": "plan_dive", "world": world, "bar": bar,
        "craft": {"design": design}, "docked": true, "takes_t": 1e6});
    for (key, x) in more.as_object().unwrap() {
        v[key] = x.clone();
    }
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// The Solar System, with the parts and two sets of ships.
fn sol() -> Kernel {
    let packs: Vec<J> = ["near-future", "space-opera"]
        .iter()
        .map(|p| {
            let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../packs");
            let text = std::fs::read_to_string(root.join(p).join("pack.json")).unwrap();
            serde_json::from_str(&text).unwrap()
        })
        .collect();
    crate::sol_tests::open_sol_with(&packs, &[])
}

/// A world of the Solar System, or a fixture.
fn at(w: &str) -> String {
    format!("{}/body:{w}", crate::sol_tests::SOL)
}

/// Every craft with engines the packs have, over every deep air: for a look, not a check.
#[test]
#[ignore]
fn census() {
    let mut k = sol();
    let parts = sse_physics::read::<sse_nav::build::ShipParts>();
    for (w, bar) in [
        ("venus", 0.55),
        ("saturn", 1.0),
        ("neptune", 1.0),
        ("uranus", 1.0),
        ("jupiter", 1.0),
        ("saturn/body:titan", 1.0),
    ] {
        for id in parts
            .designs
            .keys()
            .filter(|d| std::env::var("ONLY").map_or(true, |o| *d == &o))
        {
            let r = ask(&mut k, &at(w), bar, id, json!({"true_limit": true}));
            let p = &r["dive"]["pressed"];
            let words = r["dive"]["words"].to_string();
            if !words.contains("no engine")
                && !words.contains("too little")
                && !words.contains("too weak")
            {
                println!(
                    "{w} {id}: {words} {} | {} {} {} | strain {:.2} heat {:.3}",
                    r["message"],
                    r["dive"]["down"],
                    r["dive"]["up"],
                    r["dive"]["full_kg"],
                    p["strain"].as_f64().unwrap_or(f64::NAN),
                    p["heat"].as_f64().unwrap_or(f64::NAN),
                );
            }
        }
    }
}

/// The cloud diver is made for Saturn: full, it gets back from the 1 bar level with fuel to spare. From an orbit
/// too far up it still gets out, and says it is only to a low one.
#[test]
fn a_ship_made_for_it_climbs_out_of_saturn() {
    let mut k = sol();
    let saturn = at("saturn");
    let r = ask(&mut k, &saturn, 1.0, "guillemot", json!({}));
    let d = &r["dive"];
    assert_eq!(d["can"], true, "{r}");
    assert!(d["low_orbit_m"].is_null(), "{r}");
    assert!(d["back_with_kg"].as_f64().unwrap() > 3000.0, "{r}");
    let far = json!({"parking_radii": 3.0, "start_s": 0});
    let r = ask(&mut k, &saturn, 1.0, "guillemot", far);
    let d = &r["dive"];
    assert_eq!(d["can"], true, "{r}");
    let low = d["low_orbit_m"].as_f64().unwrap();
    assert!(low > 5.8e7 && low < 6.4e7, "{r}");
    assert!(d["words"].as_str().unwrap().contains("a low orbit"), "{r}");
    assert_eq!(
        d["leg_up"]["state"]["then"]["elements"]["a_m"].as_f64(),
        Some(low),
        "{r}"
    );
}

#[test]
fn it_refuses_what_it_cannot_answer() {
    let mut k = Kernel::new();
    for (world, bar, design, code) in [
        ("Venus", 200.0, "kittiwake", "bad_value"),
        ("Venus", 1.0, "no-such-ship", "unknown_design"),
        ("Moon", 1.0, "kittiwake", "no_air"),
    ] {
        let r = ask(&mut k, world, bar, design, json!({}));
        assert_eq!(r["code"], code, "{r}");
    }
}

/// The cloud diver goes down to Venus's clouds and back on a full load, and its true limit is the GM's alone.
#[test]
fn a_cloud_diver_dives_to_the_clouds_of_venus_and_back() {
    let mut k = sol();
    let r = ask(&mut k, &at("venus"), 0.55, "guillemot", json!({}));
    let d = &r["dive"];
    assert_eq!(d["can"], true, "{r}");
    assert!(d["pressed"]["breaks_pa"].is_null(), "{d}");
    assert!(d["pressed"]["rated_pa"].as_f64().unwrap() > 1e5);
    let n = |v: &J| v.as_f64().unwrap();
    assert!((n(&d["level"]["p_bar"]) - 0.55).abs() < 1e-9);
    assert!((n(&d["full_kg"]) - n(&d["down"]["spent_kg"]) - n(&d["at_level_kg"])).abs() < 1.0);
    let gm = ask(
        &mut k,
        &at("venus"),
        0.55,
        "guillemot",
        json!({"true_limit": true}),
    );
    assert!(n(&gm["dive"]["pressed"]["breaks_pa"]) > n(&d["pressed"]["rated_pa"]));
}

/// The drop ship is armoured and heavy: it gets down to Venus's clouds and falls short of orbit coming out, full as it
/// can be. Out of Titan's thicker air, with a seventh of the weight to lift, it comes back.
#[test]
fn a_drop_ship_gets_down_to_venus_and_not_back() {
    let mut k = sol();
    let d = ask(&mut k, &at("venus"), 0.55, "kittiwake", json!({}))["dive"].clone();
    assert_eq!(
        (&d["gets_down"], &d["can"]),
        (&json!(true), &json!(false)),
        "{d}"
    );
    let words = d["words"].as_str().unwrap();
    assert!(
        words.contains("gets down and can't climb out of Venus"),
        "{words}"
    );
    let r = ask(
        &mut k,
        &at("saturn/body:titan"),
        1.0,
        "kittiwake",
        json!({}),
    );
    assert_eq!(r["dive"]["can"], true, "{r}");
}

/// Deep on Venus the hull is past its rating by tens of times: told as a danger, and it still gets there.
#[test]
fn deep_on_venus_is_a_warning() {
    let mut k = sol();
    let r = ask(&mut k, &at("venus"), 60.0, "kittiwake", json!({}));
    let d = &r["dive"];
    assert!(d["pressed"]["strain"].as_f64().unwrap() > 20.0, "{r}");
    assert_eq!(d["gets_down"], true, "{r}");
    let h = d["hazards"].as_array().unwrap();
    assert!(
        h.iter()
            .any(|x| x["kind"] == "pressure" && x["level"] == "danger"),
        "{d}"
    );
}

fn send(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// Where a hull really gives way is never told to a player, asked for or not.
#[test]
fn the_true_limit_is_refused_to_a_player() {
    let mut k = sol();
    let r = send(
        &mut k,
        json!({"op": "set_caller", "caller": {"seat": "pilot", "authority": "player", "audience": "everyone"}, "rules": {}}),
    );
    assert_eq!(r["type"], "caller_set", "{r}");
    let r = ask(
        &mut k,
        &at("venus"),
        0.55,
        "kittiwake",
        json!({"true_limit": true}),
    );
    assert_eq!(r["code"], "not_permitted", "{r}");
    let r = ask(&mut k, &at("venus"), 0.55, "kittiwake", json!({}));
    assert!(r["dive"]["pressed"]["breaks_pa"].is_null(), "{r}");
}

/// From its orbit down to a station the wind carries round, docked there, and back up to the orbit it left.
#[test]
fn a_dive_to_a_station_is_flown_on_the_record() {
    let mut k = sol();
    let (sys, venus) = (crate::sol_tests::SOL, at("venus"));
    let mut made = |name: &str, id: &str| {
        let r = send(
            &mut k,
            json!({"op": "create", "under": sys, "name": name, "at_s": 0, "design": {"id": id, "kind": "ship", "label": name}}),
        );
        r["address"]
            .as_str()
            .unwrap_or_else(|| panic!("{r}"))
            .to_string()
    };
    let (ship, station) = (made("Diver", "guillemot"), made("Depot", "tug"));
    let put = |k: &mut Kernel, who: &str, state: J| {
        let r = send(
            k,
            json!({"op": "log_flight", "construct": who, "piece": {"from_s": 0, "mark": "authored", "state": state}, "at_s": 0}),
        );
        assert!(r["code"].is_null(), "{r}");
    };
    put(
        &mut k,
        &ship,
        json!({"kind": "orbit", "around": venus, "elements": {"a_m": 7.0e6, "e": 0.0, "epoch_s": 0}}),
    );
    put(
        &mut k,
        &station,
        json!({"kind": "aloft", "body": venus, "lat_deg": 10.0, "lon_deg": 170.0,
        "epoch_s": 0, "p_bar": 0.55, "z_m": 53000.0, "drift_deg_day": 100.0, "envelope": {"docks_kg": 50000.0}}),
    );
    let t = 86_400;
    let dive = |k: &mut Kernel, more: J| {
        let mut v = json!({"op": "plan_dive", "world": venus, "craft": {"design": "guillemot"}, "ship": ship, "takes_t": 1e6, "start_s": t});
        for (key, x) in more.as_object().unwrap() {
            v[key] = x.clone();
        }
        send(k, v)
    };
    let r = dive(&mut k, json!({"station": station}));
    let d = &r["dive"];
    assert_eq!(d["can"], true, "{r}");
    // Heavier than the station can hold up: said, and still its to do.
    let h = d["hazards"].as_array().unwrap();
    assert!(
        h.iter()
            .any(|x| x["kind"] == "station" && x["level"] == "danger"),
        "{d}"
    );
    // Hydrogen, out of the water in the cloud.
    assert_eq!(d["refuel"]["answer"], "yes", "{d}");
    assert_eq!(d["refuel"]["words"], "made there from the air it floats in");
    let down = d["leg_down"].clone();
    let (begins, docks) = (
        down["from_s"].as_i64().unwrap(),
        down["to_s"].as_i64().unwrap(),
    );
    assert!(t < begins && begins < docks);
    assert_eq!(
        down["state"]["then"],
        json!({"kind": "docked", "to": station})
    );
    // It gets there where the wind has carried the station by then.
    let lon = down["state"]["to_lon_deg"].as_f64().unwrap();
    let then = sse_nav::flightlog::drifted_lon(170.0, 100.0, 0, docks);
    assert!((lon - then).abs() < 1e-9, "{lon} {then}");
    let r = send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [down], "at_s": t, "system": sys}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let now = |k: &mut Kernel, s: i64| {
        let r = send(k, json!({"op": "ships_at", "at_s": s, "system": sys}));
        r["ships"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["construct"] == ship.as_str())
            .cloned()
            .unwrap_or(r)
    };
    let mid = now(&mut k, (begins + docks) / 2);
    assert!(mid["hop"]["height_m"].as_f64().unwrap() > 50_000.0, "{mid}");
    assert!(
        mid["words"]
            .as_str()
            .unwrap()
            .contains("diving into the air"),
        "{mid}"
    );
    // What a picture of it going is drawn from: the whole way, and what it docks with.
    let air = &mid["hop"]["air"];
    assert_eq!(
        (&air["way"], &air["to"]),
        (&json!("down"), &json!(station)),
        "{air}"
    );
    assert!(air["path"].as_array().unwrap().len() > 20, "{air}");
    let there = now(&mut k, docks + 10);
    assert_eq!(there["kind"], "docked", "{there}");
    // Docked there, only the climb is left, back to the orbit it came from.
    let (up_s, full_t) = (docks + 3600, d["full_kg"].as_f64().unwrap() / 1000.0);
    let r = dive(
        &mut k,
        json!({"start_s": up_s, "aboard_t": full_t, "takes_t": 0.0}),
    );
    let d = &r["dive"];
    assert!(d["down"].is_null() && d["leg_down"].is_null(), "{r}");
    assert_eq!(d["can"], true, "{r}");
    let up = d["leg_up"].clone();
    assert_eq!(up["from_s"].as_i64(), Some(up_s), "{up}");
    assert_eq!(up["state"]["then"]["elements"]["a_m"], 7.0e6, "{up}");
    let end_s = up["to_s"].as_i64().unwrap();
    let r = send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [up], "at_s": up_s, "system": sys}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let climbs = now(&mut k, (up_s + end_s) / 2);
    let words = climbs["words"].as_str().unwrap();
    assert!(words.contains("climbing out of the air"), "{climbs}");
    assert_eq!(now(&mut k, end_s + 10)["kind"], "orbit");
    // With no station it stands on its engines there, and says so.
    let r = dive(&mut k, json!({"start_s": end_s + 100, "bar": 0.55}));
    let then = &r["dive"]["leg_down"]["state"]["then"];
    assert_eq!(then["kind"], "aloft", "{r}");
    assert!(
        then["held"]["propellant_t"].as_f64().unwrap() > 1.0,
        "{then}"
    );
    // What it burns standing there is gone by the time it leaves.
    let down = r["dive"]["leg_down"].clone();
    let got_s = down["to_s"].as_i64().unwrap();
    let kg = r["dive"]["hold_kg_s"].as_f64().unwrap();
    send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [down], "at_s": end_s, "system": sys}),
    );
    let r = dive(
        &mut k,
        json!({"start_s": got_s + 60, "aboard_t": full_t, "takes_t": 0.0}),
    );
    let left = full_t * 1000.0 - r["dive"]["leaves_with_kg"].as_f64().unwrap();
    assert!(kg > 0.0 && left > 30.0 * kg, "{left} {kg} {r}");
}

/// A station gives what it holds and no more: its stores go down by what the ship takes, and the tanks go up by it.
#[test]
fn a_station_gives_what_its_stores_hold() {
    let (mut k, ship, station) = depot();
    let (sys, venus) = (crate::sol_tests::SOL, at("venus"));
    let stock = "resource.hydrogen.stock";
    let r = send(
        &mut k,
        json!({"op": "set_kept", "address": station, "kind": stock, "value": 2000.0, "at_s": 0}),
    );
    assert!(r["code"].is_null(), "{r}");
    let t = 86_400;
    let r = send(
        &mut k,
        json!({"op": "plan_dive", "world": venus, "craft": {"design": "guillemot"}, "ship": ship, "station": station, "takes_t": 1e6, "start_s": t}),
    );
    let d = &r["dive"];
    assert_eq!(d["refuel"]["answer"], "some", "{r}");
    assert_eq!(d["refuel"]["words"], "from the station's own stores");
    assert!((d["refuel"]["most_kg"].as_f64().unwrap() - 2000.0).abs() < 1.0);
    let took = d["took_kg"].as_f64().unwrap();
    assert!(took > 1500.0 && took <= 2000.1, "{took}");
    let down = d["leg_down"].clone();
    let docks = down["to_s"].as_i64().unwrap();
    let r = send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [down], "at_s": t, "system": sys}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    let after = docks + 3 * 86_400;
    let mut kept = |who: &str, kind: &str| {
        let r = send(
            &mut k,
            json!({"op": "record", "address": who, "at_s": after}),
        );
        r["kept"]
            .as_array()
            .unwrap()
            .iter()
            .find(|v| v["kind"] == kind)
            .and_then(|v| v["value"].as_f64())
            .unwrap_or_else(|| panic!("{r:.1500}"))
    };
    assert!((kept(&station, stock) - (2000.0 - took)).abs() < 1.0);
    let tank = kept(&ship, "fuel.propellant");
    assert!(
        (tank - d["leaves_with_kg"].as_f64().unwrap()).abs() < 1.0,
        "{tank}"
    );
}

/// A cloud diver in orbit round Venus and a station afloat in its clouds, with every pack a refuelling round reads.
fn depot() -> (Kernel, String, String) {
    depot_with(None)
}

fn depot_with(more: Option<J>) -> (Kernel, String, String) {
    let mut packs: Vec<J> = [
        "base-nav",
        "base-resources",
        "base-manifest",
        "base-ship-roles",
    ]
    .iter()
    .map(|n| {
        let at = crate::sol_tests::root().join(format!("packs/{n}/pack.json"));
        serde_json::from_str(&std::fs::read_to_string(at).unwrap()).unwrap()
    })
    .collect();
    packs.extend(more);
    let mut k = crate::sol_tests::open_sol_with(&packs, &[]);
    let (sys, venus) = (crate::sol_tests::SOL, at("venus"));
    let mut made = |name: &str, id: &str, state: J| {
        let r = send(
            &mut k,
            json!({"op": "create", "under": sys, "name": name, "at_s": 0, "design": {"id": id, "kind": "ship", "label": name}}),
        );
        let a = r["address"]
            .as_str()
            .unwrap_or_else(|| panic!("{r}"))
            .to_string();
        let r = send(
            &mut k,
            json!({"op": "log_flight", "construct": a, "piece": {"from_s": 0, "mark": "authored", "state": state}, "at_s": 0}),
        );
        assert!(r["code"].is_null(), "{r}");
        a
    };
    let ship = made(
        "Diver",
        "guillemot",
        json!({"kind": "orbit", "around": venus, "elements": {"a_m": 7.0e6, "e": 0.0, "epoch_s": 0}}),
    );
    let station = made(
        "Depot",
        "tug",
        json!({"kind": "aloft", "body": venus, "lat_deg": 10.0, "lon_deg": 170.0,
        "epoch_s": 0, "p_bar": 0.55, "z_m": 53000.0, "drift_deg_day": 100.0}),
    );
    (k, ship, station)
}

/// Deep on Venus the hull is past its makers' rating: that is on the record for a rule to start on, and nothing else
/// comes of it: the ship is still whole (Alex, 1 Jan 2027: "We don't destroy it").
#[test]
fn overpressure_is_a_value_a_rule_can_start_on() {
    let rule = json!({
        "format": "sse.pack/2", "id": "test.crush", "version": "0.1.0", "kind": ["game-system"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {"record": {"kept": [{"id": "test.crushed", "shape": "number", "range": [0.0, 1.0], "tier": "scanned", "writers": ["gm", "effect.test.crush.warns"], "describes": "pressed past its makers' rating"}]}, "triggers": {"rules": [{
            "id": "test.crush.warns",
            "when": {"on_condition": {"condition": {"if": "range", "field": "hull.strain", "above": 1.0}}},
            "scope": {"under": crate::sol_tests::SOL},
            "effects": [{"effect": "set_kept", "kind": "test.crushed", "value": 1.0, "reason": "pressed too hard"}],
            "explain": "a ship pressed harder than its makers say it stands"
        }]}}}
    });
    let (mut k, ship, _) = depot_with(Some(rule));
    let t = crate::clock::present_s() + 86_400;
    let r = send(
        &mut k,
        json!({"op": "plan_dive", "world": at("venus"), "bar": 40.0, "craft": {"design": "guillemot"}, "ship": ship, "start_s": t}),
    );
    assert!(
        r["dive"]["pressed"]["strain"].as_f64().unwrap() > 1.0,
        "{r:.900}"
    );
    let down = r["dive"]["leg_down"].clone();
    assert!(
        down["tanks"]["hull.strain"].as_f64().unwrap() > 1.0,
        "{r:.900}"
    );
    let there = down["to_s"].as_i64().unwrap();
    let r = send(
        &mut k,
        json!({"op": "commit_flight", "construct": ship, "legs": [down], "at_s": t, "system": crate::sol_tests::SOL}),
    );
    assert_eq!(r["type"], "flight_committed", "{r}");
    // In orbit before it goes nothing presses on it, and the rule keeps quiet.
    let r = send(&mut k, json!({"op": "rules_step", "at_s": t + 1}));
    assert_eq!(r["report"]["passes"], json!([]), "{r}");
    let r = send(&mut k, json!({"op": "rules_step", "at_s": there + 10}));
    let fired = r["report"]["passes"].to_string();
    assert!(
        fired.contains("test.crush.warns") && fired.contains(&ship),
        "{r}"
    );
    let r = send(
        &mut k,
        json!({"op": "ships_at", "at_s": there + 10, "system": crate::sol_tests::SOL}),
    );
    let now = r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["construct"] == json!(ship))
        .unwrap();
    assert!(now["aloft"]["strain"].as_f64().unwrap() > 1.0, "{now}");
    assert!(now["broken"].is_null() && now["kind"] == "aloft", "{now}");
}

/// A standing stop at a station afloat is the trip to its world, the dive, the filling up and the climb (DV1).
#[test]
fn orders_stop_at_a_station_in_the_air() {
    let (mut k, ship, station) = depot();
    let t = crate::clock::present_s() + 86_400;
    let fly = |k: &mut Kernel, from: &str, stops: J| {
        send(
            k,
            json!({"op": "fly", "construct": ship, "from": from, "system": crate::sol_tests::SOL, "stops": stops, "depart_s": t, "at_s": t}),
        )
    };
    let r = fly(
        &mut k,
        &at("venus"),
        json!([{"to": station, "do": "refuel"}, {"to": station, "do": "refuel"}]),
    );
    assert_eq!(r["type"], "flown", "{r:.2000}");
    let legs = r["flight"]["legs"].as_array().unwrap();
    assert_eq!(legs.len(), 4, "{r:.2000}");
    let stops = r["verdict"]["stops"].as_array().unwrap();
    assert_eq!(stops.len(), 2);
    assert_eq!(stops[0]["refuel"]["answer"], "yes", "{r:.2000}");
    // The second trip sets out with what the first came back with: on that alone it could not come back.
    assert!(
        stops[1]["refuel"]["most_kg"].as_f64().unwrap() > 50_000.0,
        "{r:.2000}"
    );
    let (a, b) = (&r["holds"][0], &r["holds"][1]);
    assert!(a["hold_s"].as_i64().unwrap() >= 2 * 86_400);
    assert!(a["leave_s"].as_i64().unwrap() < b["arrive_s"].as_i64().unwrap());
    // Filled once it can go back again on what is left, and not a third time.
    let r = fly(
        &mut k,
        &at("venus"),
        json!([{"to": station, "do": "refuel"}, {"to": station}, {"to": station}]),
    );
    assert_eq!(r["code"], "cannot_fly", "{r:.900}");
    assert!(
        r["message"]
            .as_str()
            .unwrap()
            .starts_with("cannot stop at Depot: "),
        "{r}"
    );
    // From Earth it is the crossing, then the same dive.
    let r = fly(
        &mut k,
        &at("earth"),
        json!([{"to": station, "do": "refuel"}]),
    );
    assert_eq!(r["type"], "flown", "{r:.900}");
    let legs = r["flight"]["legs"].as_array().unwrap();
    let courses: Vec<_> = legs.iter().map(|l| l["course"].as_str().unwrap()).collect();
    assert_eq!(courses, ["lambert", "hop", "hop"]);
    let stops = r["verdict"]["stops"].as_array().unwrap();
    assert_eq!((stops.len(), &stops[0]["to"]), (1, &json!(station)));
}
