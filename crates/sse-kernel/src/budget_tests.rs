//! CM3: propellant across mounts (compound ships design 5.2 and 5.3).

use serde_json::{json, Value};
use std::path::PathBuf;

const DEPOT: &str = "u:cm3/sys:0/ship:depot";
const TANKER: &str = "u:cm3/sys:0/ship:tanker";
const SHIP: &str = "u:cm3/sys:0/ship:ship";

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// A depot with a tanker on its hull (propellant line) and a ship on the
/// tanker's nose (no lines), each with a mass and a kept propellant level.
fn depot() -> crate::Kernel {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op":"load_stack","packs":[packs["fuel-tanks"]]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        json!({"op":"open_universe","id":"cm3","seed":"cm3"}),
    );
    let r = send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":100,"edits":[
            {"address":DEPOT,"field":"construct.mass","value":400000.0},
            {"address":TANKER,"field":"construct.mass","value":30000.0},
            {"address":TANKER,"field":"port.nose.place","value":"front"},
            {"address":SHIP,"field":"construct.mass","value":12000.0}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    for (a, t) in [(DEPOT, 200.0), (TANKER, 5.0), (SHIP, 1.0)] {
        let r = send(
            &mut k,
            json!({"op":"set_kept","address":a,"kind":"fuel.propellant","value":t * 1000.0,"at_s":100}),
        );
        assert_eq!(r["type"], "kept_set", "{r}");
    }
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":TANKER,"on":DEPOT,"place":"hull","clock_deg":90.0,"lines":["propellant"],"at_s":200}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":SHIP,"on":TANKER,"place":"front","port":"nose","at_s":200}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    k
}

fn transfer(k: &mut crate::Kernel, from: &str, to: &str, t: f64, at: i64) -> Value {
    send(
        k,
        json!({"op":"transfer_propellant","from":from,"to":to,"t":t,"at_s":at}),
    )
}

fn kept(k: &mut crate::Kernel, a: &str, at: i64) -> f64 {
    let u = k.universe().ok().unwrap();
    let a: sse_core::Address = a.parse().unwrap();
    match u
        .record
        .state_at(sse_chronicle::UniverseTime::seconds(at))
        .get(&a, "fuel.propellant")
    {
        // The record holds kg; these tests count tonnes, as the ops do.
        Some(sse_core::cbor::Value::Float(x)) => *x / 1000.0,
        Some(sse_core::cbor::Value::Int(i)) => *i as f64 / 1000.0,
        o => panic!("{a}: {o:?}"),
    }
}

fn mass(k: &mut crate::Kernel, a: &str, at: i64) -> f64 {
    let u = k.universe().ok().unwrap();
    let a: sse_core::Address = a.parse().unwrap();
    match u
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(at))
        .get(&a, "construct.mass")
    {
        Some(sse_core::cbor::Value::Float(x)) => *x,
        Some(sse_core::cbor::Value::Int(i)) => *i as f64,
        o => panic!("{a}: {o:?}"),
    }
}

#[test]
fn propellant_crosses_a_propellant_line_and_moves_its_mass() {
    let mut k = depot();
    let r = transfer(&mut k, DEPOT, TANKER, 60.0, 300);
    assert_eq!(r["type"], "propellant_transferred", "{r}");
    assert_eq!(r["crossed"], json!([TANKER]));
    assert_eq!(r["mass_kg"], 60000.0);
    // The levels, as absolute tonnes and kilograms, before and after.
    assert_eq!(kept(&mut k, DEPOT, 299), 200.0);
    assert_eq!(kept(&mut k, DEPOT, 300), 140.0);
    assert_eq!(kept(&mut k, TANKER, 300), 65.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 340000.0);
    assert_eq!(mass(&mut k, TANKER, 300), 90000.0);
    // And back the other way.
    let r = transfer(&mut k, TANKER, DEPOT, 15.0, 400);
    assert_eq!(r["type"], "propellant_transferred", "{r}");
    assert_eq!(kept(&mut k, TANKER, 400), 50.0);
    assert_eq!(mass(&mut k, DEPOT, 400), 355000.0);
    // The compound's mass never moved.
    for t in [250, 300, 400] {
        let s: f64 = [DEPOT, TANKER, SHIP]
            .iter()
            .map(|a| mass(&mut k, a, t))
            .sum();
        assert_eq!(s, 442000.0, "at {t} s");
    }
}

#[test]
fn a_mount_with_no_propellant_line_stops_it() {
    let mut k = depot();
    // The ship's nose mount carries no lines: neither the tanker nor the
    // depot beyond it can fill it, and it says which mount and how.
    for from in [TANKER, DEPOT] {
        let r = transfer(&mut k, from, SHIP, 1.0, 300);
        assert_eq!(r["type"], "error", "{r}");
        let m = r["message"].as_str().unwrap();
        assert!(
            m.contains(&format!("the mount of {SHIP} on {TANKER} has no lines")),
            "{m}"
        );
    }
    // Before the tanker is mounted, the two are not one compound.
    let r = transfer(&mut k, DEPOT, TANKER, 1.0, 150);
    assert!(
        r["message"]
            .as_str()
            .unwrap()
            .contains("not mounted together"),
        "{r}"
    );
    // After a release, likewise; and the release moved nothing.
    let r = send(
        &mut k,
        json!({"op":"release_construct","address":TANKER,"at_s":500}),
    );
    assert_eq!(r["type"], "construct_released", "{r}");
    let r = transfer(&mut k, DEPOT, TANKER, 1.0, 600);
    assert!(
        r["message"]
            .as_str()
            .unwrap()
            .contains("not mounted together"),
        "{r}"
    );
    assert_eq!(kept(&mut k, DEPOT, 600), 200.0);
    assert_eq!(mass(&mut k, TANKER, 600), 30000.0);
}

#[test]
fn it_never_draws_more_than_a_tank_holds_or_a_level_it_cannot_count() {
    let mut k = depot();
    let r = transfer(&mut k, TANKER, DEPOT, 5.5, 300);
    assert_eq!(r["code"], "not_enough", "{r}");
    // A level never set reads full, which has no number: refused, naming the fix.
    let other = "u:cm3/sys:0/ship:other";
    send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":100,"edits":[
            {"address":other,"field":"construct.mass","value":1000.0}]}),
    );
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":other,"on":DEPOT,"place":"hull","clock_deg":270.0,"lines":["propellant"],"at_s":200}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    let r = transfer(&mut k, DEPOT, other, 1.0, 300);
    assert!(
        r["message"].as_str().unwrap().contains("set it first"),
        "{r}"
    );
    // Nothing moved on any refusal.
    assert_eq!(kept(&mut k, TANKER, 300), 5.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 400000.0);
    // A transfer slipped in before a later one would be undone by it.
    assert_eq!(
        transfer(&mut k, DEPOT, TANKER, 10.0, 400)["type"],
        "propellant_transferred"
    );
    let r = transfer(&mut k, DEPOT, TANKER, 10.0, 300);
    assert!(r["message"].as_str().unwrap().contains("date order"), "{r}");
}

fn burn(k: &mut crate::Kernel, on: &str, at: i64, t: f64, tanks: Value) -> Value {
    send(
        k,
        json!({"op":"log_flight","construct":on,"at_s":at,"event":{
            "at_s":at,"kind":"burn","dv_m_s":100.0,"propellant_t":t,"tanks":tanks,"mark":"authored"}}),
    )
}

#[test]
fn a_burn_draws_the_tanks_it_names_and_its_mass_leaves_as_exhaust() {
    let mut k = depot();
    // The tanker burns 15 t: 10 from the depot's tanks across the line, 5 of its own.
    let r = burn(
        &mut k,
        TANKER,
        300,
        15.0,
        json!([{"tank":DEPOT,"t":10.0},{"tank":"tanker","t":5.0}]),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    assert_eq!(r["drawn"].as_array().unwrap().len(), 2, "{r}");
    assert!(r["burn_event"].is_string(), "{r}");
    assert_eq!(kept(&mut k, DEPOT, 300), 190.0);
    assert_eq!(kept(&mut k, TANKER, 300), 0.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 390000.0);
    assert_eq!(mass(&mut k, TANKER, 300), 25000.0);
    // The stack is 15 t lighter: what burned is gone, to the kilogram.
    let s: f64 = [DEPOT, TANKER, SHIP]
        .iter()
        .map(|a| mass(&mut k, a, 300))
        .sum();
    assert_eq!(s, 442000.0 - 15000.0);
    // A burn that names no tanks is logged as before and draws nothing.
    let r = send(
        &mut k,
        json!({"op":"log_flight","construct":SHIP,"at_s":310,"event":{
            "at_s":310,"kind":"burn","dv_m_s":5.0,"propellant_t":0.1,"mark":"authored"}}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    assert!(
        r.get("drawn").is_none() && r.get("burn_event").is_none(),
        "{r}"
    );
    assert_eq!(kept(&mut k, SHIP, 310), 1.0);
}

#[test]
fn a_burn_cannot_draw_past_a_mount_with_no_line_or_more_than_it_says() {
    let mut k = depot();
    let tries = [
        // The ship's nose mount has no lines: it cannot draw the tanker.
        (SHIP, 1.0, json!([{"tank":TANKER,"t":1.0}]), "no lines"),
        // More than the tank holds.
        (TANKER, 6.0, json!([{"tank":TANKER,"t":6.0}]), "less than"),
        // Draws that do not add to what the burn says it used.
        (
            TANKER,
            4.0,
            json!([{"tank":DEPOT,"t":3.0}]),
            "make them agree",
        ),
        // Two draws on one tank count together.
        (
            TANKER,
            6.0,
            json!([{"tank":TANKER,"t":3.0},{"tank":TANKER,"t":3.0}]),
            "less than",
        ),
    ];
    for (on, t, tanks, says) in tries {
        let r = burn(&mut k, on, 300, t, tanks);
        assert_eq!(r["type"], "error", "{r}");
        assert!(r["message"].as_str().unwrap().contains(says), "{says}: {r}");
    }
    // Nothing was drawn, and no entry was written.
    assert_eq!(kept(&mut k, TANKER, 300), 5.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 400000.0);
    let log = send(&mut k, json!({"op":"flight_log","construct":TANKER}));
    assert!(!log.to_string().contains("\"kind\":\"burn\""), "{log}");
}

fn staging(k: &mut crate::Kernel, q: Value) -> Value {
    let mut q = q;
    q["op"] = "staging_dv".into();
    send(k, q)
}

fn near(a: f64, b: f64) -> bool {
    (a - b).abs() <= 1e-12 * b.abs().max(1.0)
}

#[test]
fn a_stack_drops_each_stage_as_it_empties() {
    let mut k = depot();
    // Three stages of round numbers and a 45 t payload, burned in turn.
    let stages = json!([
        {"dry_kg":130000.0,"propellant_kg":2100000.0,"exhaust_m_s":2600.0},
        {"dry_kg":40000.0,"propellant_kg":450000.0,"exhaust_m_s":4200.0},
        {"dry_kg":12000.0,"propellant_kg":110000.0,"exhaust_m_s":4200.0}]);
    let r = staging(
        &mut k,
        json!({"stages":stages,"payload_kg":45000.0,"at_s":300}),
    );
    assert_eq!(r["type"], "staging_worked", "{r}");
    assert_eq!(r["block"], "sse.ship.stage_dv");
    let s = r["stages"].as_array().unwrap();
    // Masses to the kilogram: each stage lights with what is left after the last dropped.
    let m: Vec<(f64, f64, f64)> = s
        .iter()
        .map(|x| {
            (
                x["start_kg"].as_f64().unwrap(),
                x["burnout_kg"].as_f64().unwrap(),
                x["dropped_kg"].as_f64().unwrap(),
            )
        })
        .collect();
    assert_eq!(
        m,
        vec![
            (2887000.0, 787000.0, 130000.0),
            (657000.0, 207000.0, 40000.0),
            (167000.0, 57000.0, 12000.0)
        ]
    );
    // The relativistic rocket law (SS1): Tsiolkovsky's figures (3379.3368212383825, 4850.853945920814,
    // 4514.758687245261; 12744.949454404457 in all) less a part in about ten billion, (dv / c)^2 / 3.
    for (x, (want, classical)) in s.iter().zip([
        (3379.336821095253, 3379.3368212383825),
        (4850.853945497471, 4850.853945920814),
        (4514.758686903957, 4514.758687245261),
    ]) {
        let got = x["dv_m_s"].as_f64().unwrap();
        assert!(near(got, want), "{x}");
        assert!(got < classical, "{x}");
    }
    let total = r["dv_m_s"].as_f64().unwrap();
    assert!(near(total, 12744.949446726396), "{total}");
    assert!(total < 12744.949454404457);
    // Carrying every empty stage to the end gives less: staging is why rockets have stages.
    let mut kept = stages.clone();
    for x in kept.as_array_mut().unwrap() {
        x["drops"] = false.into();
    }
    let r2 = staging(
        &mut k,
        json!({"stages":kept,"payload_kg":45000.0,"at_s":300}),
    );
    let held = r2["dv_m_s"].as_f64().unwrap();
    assert!(held < total - 2000.0, "kept {held} vs dropped {total}");
}

#[test]
fn a_stage_can_be_a_construct_read_at_its_date() {
    let mut k = depot();
    // The tanker: 30 t in all, 5 t of it propellant; the ship rides on top.
    let r = staging(
        &mut k,
        json!({"stages":[{"construct":TANKER,"exhaust_m_s":3000.0}],"payload":[SHIP],"at_s":300}),
    );
    assert_eq!(r["type"], "staging_worked", "{r}");
    let s = &r["stages"][0];
    assert_eq!(s["start_kg"], 42000.0);
    assert_eq!(s["burnout_kg"], 37000.0);
    assert!(
        near(
            s["dv_m_s"].as_f64().unwrap(),
            3000.0 * sse_core::math::ln(42000.0 / 37000.0)
        ),
        "{s}"
    );
    // A construct with no kept level names the fix.
    let other = "u:cm3/sys:0/ship:other";
    send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":100,"edits":[
            {"address":other,"field":"construct.mass","value":1000.0}]}),
    );
    let r = staging(
        &mut k,
        json!({"stages":[{"construct":other,"exhaust_m_s":3000.0}],"at_s":300}),
    );
    assert!(r["message"].as_str().unwrap().contains("set it"), "{r}");
}

/// CM5 part 3: boosters beside a core. Core and boosters light together;
/// while all burn, the stack's exhaust speed is total thrust over total mass
/// flow; the boosters drop when they empty and the core burns on alone. The
/// sum is checked against the closed form worked by hand, and against the
/// same propellant burned with the core's exhaust alone.
#[test]
fn boosters_burn_beside_the_core_and_drop_when_empty() {
    let mut k = depot();
    let ln = sse_core::math::ln;
    // Core: 20 t dry, 200 t propellant, 2 MN at 3000 m/s (667 kg/s).
    // Two boosters: 10 t dry, 100 t propellant, 3 MN at 2500 m/s each (1200 kg/s, empty after 83.3 s).
    let booster =
        json!({"dry_kg":10000.0,"propellant_kg":100000.0,"exhaust_m_s":2500.0,"thrust_n":3.0e6});
    let r = staging(
        &mut k,
        json!({"stages":[{"dry_kg":20000.0,"propellant_kg":200000.0,"exhaust_m_s":3000.0,"thrust_n":2.0e6,
            "beside":[booster, booster]}],"payload_kg":10000.0,"at_s":300}),
    );
    assert_eq!(r["type"], "staging_worked", "{r}");
    let s = &r["stages"][0];
    assert_eq!(s["blend_block"], "sse.ship.blended_exhaust");
    let ph = s["phases"].as_array().unwrap();
    assert_eq!(ph.len(), 2, "{s}");
    // By hand: flows, the first phase's length, the core's burn in it, the blend, then the core alone.
    let (fc, fb) = (2.0e6 / 3000.0, 3.0e6 / 2500.0);
    let t1 = 100000.0 / fb;
    let core1 = fc * t1;
    let v1 = 8.0e6 / (2.0e6 / 3000.0 + 6.0e6 / 2500.0);
    let m0 = 10000.0 + 220000.0 + 2.0 * 110000.0;
    let m1 = m0 - 200000.0 - core1;
    let m2 = m1 - 20000.0;
    let m3 = m2 - (200000.0 - core1);
    assert!(near(ph[0]["seconds"].as_f64().unwrap(), t1));
    assert_eq!(ph[0]["firing"], 3);
    assert!(
        near(ph[0]["exhaust_m_s"].as_f64().unwrap(), v1),
        "{}",
        ph[0]
    );
    assert!(near(ph[0]["burnout_kg"].as_f64().unwrap(), m1));
    assert_eq!(ph[0]["dropped_kg"], 20000.0);
    assert!(near(ph[1]["start_kg"].as_f64().unwrap(), m2));
    assert!(near(ph[1]["exhaust_m_s"].as_f64().unwrap(), 3000.0));
    assert!(near(s["burnout_kg"].as_f64().unwrap(), m3));
    assert_eq!(s["dropped_kg"], 40000.0);
    // Tsiolkovsky's sum, which the relativistic law (SS1) undercuts by about (dv / c)^2 / 3: a part in ten billion here.
    let want = v1 * ln(m0 / m1) + 3000.0 * ln(m2 / m3);
    let got = r["dv_m_s"].as_f64().unwrap();
    assert!((got / want - 1.0).abs() < 1e-8, "{got} vs {want}");
    assert!(got < want, "{got} vs {want}");
    // Kept on to the end, the boosters' empty shells cost speed.
    let mut held = booster.clone();
    held["drops"] = false.into();
    let r2 = staging(
        &mut k,
        json!({"stages":[{"dry_kg":20000.0,"propellant_kg":200000.0,"exhaust_m_s":3000.0,"thrust_n":2.0e6,
            "beside":[held, held]}],"payload_kg":10000.0,"at_s":300}),
    );
    assert!(
        r2["dv_m_s"].as_f64().unwrap() < want - 100.0,
        "{}",
        r2["dv_m_s"]
    );
    // Side by side without a thrust is refused, naming the fix.
    let r3 = staging(
        &mut k,
        json!({"stages":[{"dry_kg":20000.0,"propellant_kg":200000.0,"exhaust_m_s":3000.0,
            "beside":[booster]}],"at_s":300}),
    );
    assert!(r3["message"].as_str().unwrap().contains("thrust_n"), "{r3}");
}

#[test]
fn a_hose_the_game_master_runs_crosses_any_mount_and_starts_from_what_is_said_to_be_held() {
    let mut k = depot();
    // The ship is on the tanker's nose by a mount that carries nothing.
    let ask = |t: f64, more: Value| {
        let mut r = json!({"op":"transfer_propellant","from":DEPOT,"to":SHIP,"t":t,"at_s":300});
        for (key, v) in more.as_object().unwrap() {
            r[key] = v.clone();
        }
        r
    };
    let r = send(&mut k, ask(40.0, json!({})));
    assert_eq!(r["type"], "error", "{r}");
    let r = send(&mut k, ask(40.0, json!({"authored":true})));
    assert_eq!(r["type"], "propellant_transferred", "{r}");
    assert_eq!(kept(&mut k, DEPOT, 300), 160.0);
    assert_eq!(kept(&mut k, SHIP, 300), 41.0);
    assert_eq!(mass(&mut k, DEPOT, 300), 360000.0);
    assert_eq!(mass(&mut k, SHIP, 300), 52000.0);
    // One whose tank was never set, and whose weight is its build's: what is said to be in it is where it starts.
    const NEW: &str = "u:cm3/sys:0/ship:new";
    let r = send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":310,"edits":[
            {"address":NEW,"field":"port.nose.place","value":"front"}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let r = send(
        &mut k,
        json!({"op":"mount_construct","address":NEW,"on":DEPOT,"place":"behind","at_s":320}),
    );
    assert_eq!(r["type"], "construct_mounted", "{r}");
    let from_new = |more: Value| {
        let mut r = json!({"op":"transfer_propellant","from":NEW,"to":DEPOT,"t":30.0,"at_s":330,"authored":true});
        for (key, v) in more.as_object().unwrap() {
            r[key] = v.clone();
        }
        r
    };
    let r = send(&mut k, from_new(json!({})));
    assert_eq!(r["type"], "error", "{r}");
    let r = send(&mut k, from_new(json!({"from_held_t":120.0})));
    assert_eq!(r["type"], "propellant_transferred", "{r}");
    assert_eq!(kept(&mut k, NEW, 330), 90.0);
    assert_eq!(kept(&mut k, DEPOT, 330), 190.0);
    assert_eq!(mass(&mut k, DEPOT, 330), 390000.0);
    // Let go, no word reaches across.
    let r = send(
        &mut k,
        json!({"op":"release_construct","address":NEW,"at_s":340}),
    );
    assert_eq!(r["type"], "construct_released", "{r}");
    let mut late = from_new(json!({}));
    late["at_s"] = json!(350);
    let r = send(&mut k, late);
    assert_eq!(r["code"], "transfer_refused", "{r}");
}
