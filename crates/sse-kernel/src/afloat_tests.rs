//! `float_craft`, splashdowns and a launch from the sea, on surveyed worlds (FL1, FL2).
use serde_json::{json, Value};

fn send(k: &mut crate::Kernel, q: Value) -> Value {
    serde_json::to_value(k.handle(serde_json::from_value(q).unwrap())).unwrap()
}
/// A capsule about Apollo's size, its mass low.
fn capsule() -> Value {
    json!({"name": "capsule", "mass_kg": 5000.0, "mass_at_m": 1.05, "spread_m": 1.15, "stations": [
        {"at_m": 0.0, "width_m": 0.0}, {"at_m": 0.03, "width_m": 1.05}, {"at_m": 0.12, "width_m": 2.1},
        {"at_m": 0.43, "width_m": 3.91}, {"at_m": 3.2, "width_m": 0.8}]})
}
/// Mid Pacific.
const SEA: [f64; 2] = [10.0, -150.0];

#[test]
fn a_capsule_floats_in_the_pacific_and_not_on_dry_land() {
    let mut k = crate::Kernel::new();
    let mut ask = |at: [f64; 2], more: Value| {
        let mut q = json!({"op": "float_craft", "fixture": "Earth", "quick": true, "hull": capsule(), "lat_deg": at[0], "lon_deg": at[1]});
        q.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        send(&mut k, q)
    };
    let r = ask(
        SEA,
        json!({"speed_m_s": 9.0, "lean_deg": 25.0, "waves": [{"wavelength_m": 100.0, "amplitude_m": 1.0, "period_s": 8.0}]}),
    );
    assert_eq!(r["type"], "craft_floated", "{r}");
    let f = &r["float"];
    assert_eq!(f["afloat"]["result"], "floats", "{f}");
    assert_eq!(f["rest"]["way"], "upright");
    assert!(
        (900.0..1100.0).contains(&f["liquid"]["density_kg_m3"].as_f64().unwrap()),
        "{}",
        f["liquid"]
    );
    // It rides a long wave as a cork does.
    assert!(
        (f["rides"][0]["rise_m"].as_f64().unwrap() - 1.0).abs() < 0.2,
        "{}",
        f["rides"]
    );
    assert!(f["hit"]["peak_g"].as_f64().unwrap() > 1.0);
    assert!(f["settling"].as_array().unwrap().len() > 100);
    let dry = ask([45.0, 100.0], json!({}));
    assert_eq!(dry["code"], "no_liquid", "{dry}");
}

#[test]
fn a_capsule_under_its_parachute_splashes_down() {
    let mut k = crate::Kernel::new();
    let lander = json!({"name": "capsule", "mass_kg": 5000.0, "area_m2": 12.0, "cd": 1.3, "nose_radius_m": 4.7, "lift_to_drag": 0.3, "g_limit": 20.0,
        "chute": {"area_m2": 1500.0, "cd": 0.75, "max_mach": 0.6, "max_q_pa": 6000.0}});
    let mut fly = |more: Value| {
        let mut q = json!({"op": "plan_descent", "fixture": "Earth", "quick": true, "lander": lander, "lat_deg": SEA[0], "lon_deg": SEA[1]});
        q.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        let r = send(&mut k, q);
        assert_eq!(r["type"], "descent_planned", "{r}");
        r["descent"].clone()
    };
    // With nothing said of its hull the site is as bad as it was.
    let blind = fly(json!({}));
    assert_eq!(blind["verdict"], "landed-on-a-bad-site");
    let d = fly(json!({"splash": {"hull": capsule(), "lean_deg": 27.5}}));
    assert_eq!(
        d["verdict"], "splashed-down",
        "{} {}",
        d["hazards"], d["descent"]["outcome"]
    );
    assert_eq!(d["splash"]["rest"]["way"], "upright");
    // A barge's deck keeps a lander out of the sea.
    let b = fly(
        json!({"deck": {"name": "barge", "rated_kg": 5.0e5, "radius_m": 20.0, "height_m": 6.0}}),
    );
    assert_eq!(b["verdict"], "landed", "{}", b["hazards"]);
}

#[test]
fn sea_dragon_leaves_from_the_sea_and_not_from_the_shore() {
    let mut k = crate::Kernel::new();
    let stage = |name: &str, dry: f64, fuel: f64, long: f64, e: Value| json!({"name": name, "dry_kg": dry, "propellant_kg": fuel, "length_m": long, "width_m": 23.0, "engines": [e]});
    let rocket = json!({"name": "Sea Dragon", "payload_kg": 5.5e5, "length_m": 150.0, "width_m": 23.0, "stages": [
        stage("first stage", 1.3e6, 1.03e7, 68.0, json!({"count": 1, "thrust_n": 3.558e8, "isp_s": 265.0, "exit_width_m": 12.0})),
        stage("second stage", 5.3e5, 5.37e6, 55.0, json!({"count": 1, "vacuum_thrust_n": 6.28e7, "vacuum_isp_s": 409.0, "exit_width_m": 16.0}))]});
    let mut fly = |at: [f64; 2]| {
        send(
            &mut k,
            json!({"op": "plan_ascent", "fixture": "Earth", "quick": true, "lat_deg": at[0], "lon_deg": at[1], "rocket": rocket, "afloat": true}),
        )
    };
    let r = fly(SEA);
    assert_eq!(r["type"], "ascent_planned", "{r}");
    let a = &r["ascent"];
    assert_eq!(a["verdict"], "orbit", "{}", a["ascent"]["outcome"]);
    let under = a["afloat"]["mouth_m"].as_f64().unwrap();
    assert!((50.0..110.0).contains(&under), "{}", a["afloat"]);
    let first = &a["ascent"]["telemetry"][0];
    assert!(
        (first["altitude_m"].as_f64().unwrap() + under).abs() < 1e-6,
        "{first}"
    );
    assert_eq!(fly([45.0, 100.0])["code"], "no_liquid");
}

#[test]
fn a_booster_lands_on_a_barge_that_can_carry_it() {
    let mut k = crate::Kernel::new();
    // An empty first stage, on its own legs and engines.
    let lander = json!({"name": "booster", "mass_kg": 30000.0, "area_m2": 10.8, "cd": 1.0, "nose_radius_m": 1.8, "lift_to_drag": 0.0, "g_limit": 12.0,
        "engine": {"thrust_n": 800000.0, "isp_s": 282.0, "propellant_kg": 4000.0}});
    let barge = |mass_kg: f64, wide: f64, amp: f64| {
        json!({"name": "the barge", "rated_kg": 200000.0, "radius_m": 15.0, "height_m": 6.1, "afloat": {
            "hull": {"mass_kg": mass_kg, "mass_at_m": 45.0, "mass_up_m": 3.0, "square": true, "stations": [
                {"at_m": 0.0, "width_m": wide, "depth_m": 6.1, "up_m": 3.05}, {"at_m": 91.0, "width_m": wide, "depth_m": 6.1, "up_m": 3.05}]},
            "waves": [{"wavelength_m": 100.0, "amplitude_m": amp, "period_s": 8.0, "along_deg": 90.0}]}})
    };
    let mut fly = |at: [f64; 2], deck: Value| {
        let r = send(
            &mut k,
            json!({"op": "plan_descent", "fixture": "Earth", "quick": true, "lander": lander, "lat_deg": at[0], "lon_deg": at[1], "deck": deck}),
        );
        assert_eq!(r["type"], "descent_planned", "{r}");
        r["descent"].clone()
    };
    let says = |p: &Value, kind: &str| {
        p["hazards"]
            .as_array()
            .unwrap()
            .iter()
            .find(|h| h["kind"] == kind)
            .cloned()
            .unwrap_or_default()
    };
    let calm = fly(SEA, barge(4.0e6, 30.0, 0.2));
    assert_eq!(
        says(&calm, "floating")["level"],
        "ok",
        "{}",
        calm["hazards"]
    );
    assert_eq!(calm["verdict"], "landed", "{}", calm["hazards"]);
    // The same barge in high waves tips too far, or comes up too fast to meet.
    let rough = fly(SEA, barge(4.0e6, 30.0, 6.0));
    assert_eq!(
        rough["verdict"], "landed-on-a-bad-site",
        "{}",
        rough["hazards"]
    );
    // A narrow one stands by itself and falls over with a craft on it, and none floats ashore.
    let narrow = fly(SEA, barge(3.0e5, 4.9, 0.0));
    assert_eq!(
        says(&narrow, "floating")["level"],
        "danger",
        "{}",
        narrow["hazards"]
    );
    let ashore = fly([45.0, 100.0], barge(4.0e6, 30.0, 0.0));
    assert_eq!(
        says(&ashore, "floating")["level"],
        "danger",
        "{}",
        ashore["hazards"]
    );
}
