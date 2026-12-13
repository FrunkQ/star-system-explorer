//! GZ2: `place_chain`, one read for the whole chain. Each rung must agree
//! with the op that owns that level, so the journey and the views read one
//! place.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");

fn adopted(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": seed, "seed": seed}),
    );
    assert!(r["type"] != "error", "{r}");
    let r = send(&mut k, json!({"op": "adopt", "import_v3": SOL}));
    assert_eq!(r["type"], "adopted", "{r}");
    k
}

fn rung<'a>(c: &'a Value, name: &str) -> &'a Value {
    c["rungs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|r| r["rung"] == name)
        .unwrap_or_else(|| panic!("no {name} rung in {c}"))
}

fn v3(v: &Value) -> [f64; 3] {
    serde_json::from_value(v.clone()).unwrap()
}

#[test]
fn every_rung_agrees_with_the_op_that_owns_its_level() {
    let mut k = adopted("pc1");
    let home = send(&mut k, json!({"op": "home_galaxy"}));
    let slot = send(
        &mut k,
        json!({"op": "star_slot", "system": "u:pc1/sys:@sn-sol"}),
    );
    let r = send(
        &mut k,
        json!({"op": "place_chain", "address": "u:pc1/sys:@sn-sol/body:@moon", "lat_deg": 10.0, "lon_deg": 20.0}),
    );
    assert_eq!(r["type"], "place_chain", "{r}");
    let c = &r["chain"];
    let names: Vec<&str> = c["rungs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["rung"].as_str().unwrap())
        .collect();
    assert_eq!(
        names,
        ["web", "cluster", "galaxy", "stars", "system", "world"]
    );

    // Web and cluster: the home halo of `home_galaxy`, at its place today
    // (GZ15: the web's step may carry it out of the cell it started in),
    // drifting as `home_galaxy` says.
    let web = rung(c, "web");
    let cl = rung(c, "cluster");
    assert_eq!(cl["target"], home["home"]["halo"]);
    let off = v3(&cl["position"]["value"]);
    assert_eq!(cl["velocity"]["value"], home["home"]["drift_kms"]);
    let drift = v3(&cl["velocity"]["value"]);
    assert!(drift.iter().any(|x| x.abs() > 1.0), "{drift:?}");
    let centre = v3(&web["position"]["value"]);
    let pos = v3(&home["home"]["position_mpc"]);
    for i in 0..3 {
        assert!((centre[i] + off[i] - pos[i]).abs() < 1e-9);
    }

    // Galaxy and stars: the slot star, inside its 10 pc cell, at the place
    // `star_slot` gives.
    let st = rung(c, "stars");
    assert_eq!(st["target"], slot["slot"]["star"]);
    let cell = rung(c, "galaxy")["size"]["value"].as_f64().unwrap();
    let inner = v3(&st["position"]["value"]);
    assert!(
        inner[..2].iter().all(|x| x.abs() <= 0.5 * cell + 1e-9),
        "{inner:?}"
    );
    let g = v3(&rung(c, "galaxy")["position"]["value"]);
    let xyz = v3(&slot["slot"]["xyz_pc"]);
    let gr = (g[0] * g[0] + g[1] * g[1]).sqrt() * 1000.0;
    let sr = (xyz[0] * xyz[0] + xyz[1] * xyz[1]).sqrt();
    assert!((gr - sr).abs() < cell, "cell at {gr} pc, star at {sr} pc");
    // A star's speed against its local rest is a few tens of km/s, not the
    // galaxy's rotation.
    let v = v3(&st["velocity"]["value"]);
    let speed = (v[0] * v[0] + v[1] * v[1] + v[2] * v[2]).sqrt();
    assert!(
        speed < 150.0,
        "{speed} km/s against the local standard of rest"
    );

    // System: where `orbits_at` puts the body at the same time.
    let at = c["at_s"].as_i64().unwrap();
    let o = send(
        &mut k,
        json!({"op": "orbits_at", "system": "u:pc1/sys:@sn-sol", "at_s": [at]}),
    );
    let body = o["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["address"] == "u:pc1/sys:@sn-sol/body:@moon")
        .unwrap();
    let sys_m = v3(&body["at"][0]["sys_m"]);
    let au = v3(&rung(c, "system")["position"]["value"]);
    for i in 0..3 {
        assert!((au[i] * 1.495_978_707e11 - sys_m[i]).abs() < 1.0);
    }
    // Site: on the body's surface.
    let w = rung(c, "world");
    let p = v3(&w["position"]["value"]);
    let r = rung(c, "system")["size"]["value"].as_f64().unwrap();
    assert!(((p[0] * p[0] + p[1] * p[1] + p[2] * p[2]).sqrt() - r).abs() < 1e-6);
}

#[test]
fn every_shortcut_and_choice_is_marked() {
    let mut k = adopted("pc2");
    let c = send(
        &mut k,
        json!({"op": "place_chain", "address": "u:pc2/sys:@sn-sol"}),
    )["chain"]
        .clone();
    let marks = |name: &str| -> Vec<String> {
        rung(&c, name)["marks"]
            .as_array()
            .unwrap()
            .iter()
            .map(|m| m["mark"].as_str().unwrap().to_string())
            .collect()
    };
    // GZ15 gave the halo its place and drift: no rung is "not modelled".
    for r in ["web", "cluster"] {
        assert!(!marks(r).contains(&"not modelled".to_string()), "{c}");
        assert!(!marks(r).contains(&"stand-in".to_string()), "{c}");
    }
    assert!(marks("cluster").contains(&"assumed".to_string()));
    // The synthetic Sol's star is authored over the drawn one.
    assert!(marks("stars").contains(&"authored over".to_string()), "{c}");
    // The GM's choice of home is marked as theirs.
    let h = send(&mut k, json!({"op": "home_galaxy"}));
    let cell = h["home"]["cell"].clone();
    let pick = |n: u32| format!("u:pc2/cell:{}.{}.{}/halo:{n}", cell[0], cell[1], cell[2]);
    let other = if pick(0) == h["home"]["halo"] {
        pick(1)
    } else {
        pick(0)
    };
    let r = send(&mut k, json!({"op": "set_home", "halo": other}));
    assert!(r["type"] != "error", "{r}");
    let c = send(
        &mut k,
        json!({"op": "place_chain", "address": "u:pc2/sys:@sn-sol"}),
    );
    let cl = rung(&c["chain"], "cluster");
    assert_eq!(cl["target"], other.as_str());
    assert!(cl["marks"].to_string().contains("\"chosen\""), "{cl}");
    // Nothing outside the record.
    let e = send(
        &mut k,
        json!({"op": "place_chain", "address": "u:pc2/sys:@99"}),
    );
    assert_eq!(e["type"], "error");
}
