//! `plan_descent` with `blast`: what a landing does to the ground it lands on.
use serde_json::{json, Value};

fn plan(k: &mut crate::Kernel, more: Value) -> Value {
    let mut q = json!({"op": "plan_descent", "fixture": "Moon", "quick": true, "lander": "moon-lander",
        "lat_deg": -43.0, "lon_deg": -11.0,
        "blast": {"exit_width_m": 1.5, "nozzle_height_m": 0.8, "feet": {"count": 4, "width_m": 0.9, "give_m": 0.8}}});
    for (key, v) in more.as_object().unwrap() {
        q[key] = v.clone();
    }
    let r = serde_json::to_value(k.handle(serde_json::from_value(q).unwrap())).unwrap();
    assert_eq!(r["type"], "descent_planned", "{r}");
    r["descent"].clone()
}

#[test]
fn a_landing_on_open_ground_leaves_its_mark_there() {
    let mut k = crate::Kernel::new();
    let d = plan(&mut k, json!({}));
    println!("{}", d["blast"]);
    let b = &d["blast"];
    let swept = b["swept"]["depth_m"].as_f64().unwrap();
    assert!((0.002..0.2).contains(&swept), "{b}");
    // This lander brakes at full thrust to the last: the jet bears harder than the ground does.
    assert!(b["jet_pa"].as_f64() > b["bears_pa"].as_f64(), "{b}");
    assert!(b["pit"].is_object(), "{b}");
    assert!((0.01..0.4).contains(&b["foot_m"].as_f64().unwrap()), "{b}");
    // Not asked, not answered, and the landing is the same landing.
    let plain = plan(&mut k, json!({"blast": null}));
    assert!(plain.get("blast").is_none());
    assert_eq!(plain["descent"], d["descent"]);
    // A deck takes the jet; the ground under it keeps no mark.
    let deck = json!({"deck": {"name": "Pad", "rated_kg": 1.0e6, "radius_m": 20.0}});
    assert!(plan(&mut k, deck)["blast"].is_null());
}

#[test]
fn a_landing_in_air_digs_rather_than_sweeps() {
    let mut k = crate::Kernel::new();
    let mut seen = 0;
    for i in 0..12 {
        let d = plan(
            &mut k,
            json!({"fixture": "Mars", "lander": "mars-lander", "lat_deg": 0.0, "lon_deg": -180.0 + 30.0 * i as f64}),
        );
        println!("{} {}", d["verdict"], d["blast"]);
        if d["blast"]["pit"].is_object() {
            seen += 1;
        }
    }
    assert!(seen > 0);
}

#[test]
fn a_heavy_ship_stands_on_damp_ground_and_sinks_in_dry() {
    let mut k = crate::Kernel::new();
    let ship = json!({"name": "Drop ship", "mass_kg": 111_000.0, "area_m2": 300.0, "cd": 1.3, "nose_radius_m": 4.0,
        "heat_limit_w_cm2": 66.0, "touchdown_m_s": 3.0, "lift_to_drag": 0.5, "belly_down": true,
        "engine": {"thrust_n": 1_571_200.0, "isp_s": 890.0, "propellant_kg": 74_000.0,
            "vacuum_thrust_n": 1_765_200.0, "vacuum_isp_s": 1000.0}});
    let blast = json!({"exit_width_m": 2.0, "engines": 4, "engine_ring_m": 11.72, "nozzle_height_m": 0.78,
        "feet": {"count": 4, "width_m": 1.0, "give_m": 0.18}});
    let mut sunk = |lat: f64, lon: f64| {
        let at = json!({"fixture": "Earth", "lander": ship, "blast": blast, "lat_deg": lat, "lon_deg": lon});
        let d = plan(&mut k, at);
        assert_eq!(d["verdict"], "landed");
        d["blast"]["foot_m"].as_f64().unwrap()
    };
    // Nine tenths of what could dry up does; in the desert belt, one in fourteen. Both have metres of loose ground.
    let (rained, desert) = (sunk(-10.0, 60.0), sunk(-30.0, 120.0));
    println!("{rained} {desert}");
    assert!((0.03..0.12).contains(&rained), "{rained}");
    assert!((0.4..1.2).contains(&desert), "{desert}");
}

/// Starship's Moon lander, as its pack flies it: heavy, its small landing
/// engines 33 m up its sides.
#[test]
fn a_ship_that_sets_down_on_high_engines_digs_no_pit() {
    let mut k = crate::Kernel::new();
    let ring = json!({"from_m": 100.0, "n": 24, "thrust_n": 45_000.0, "up_m": 33.4, "out_m": 4.63, "mouth_m": 0.25});
    let mut land = |high: bool| {
        let mut ship = json!({"name": "Moon ship", "mass_kg": 536_700.0, "area_m2": 63.6, "cd": 1.0,
            "nose_radius_m": 4.5, "g_limit": 6.0, "touchdown_m_s": 3.0,
            "engine": {"thrust_n": 7.5e6, "isp_s": 380.0, "vacuum_thrust_n": 7.5e6,
                "vacuum_isp_s": 380.0, "propellant_kg": 330_000.0}});
        let mut blast = json!({"exit_width_m": 1.3, "engines": 3, "engine_ring_m": 1.5, "nozzle_height_m": 2.0});
        if high {
            ship["sets_down_on"] = ring.clone();
            blast = json!({"exit_width_m": 0.5, "engines": 24, "engine_ring_m": 4.63, "nozzle_height_m": 33.4});
        }
        plan(&mut k, json!({"lander": ship, "blast": blast}))["blast"].clone()
    };
    let (high, tail) = (land(true), land(false));
    println!("{high}\n{tail}");
    assert!(high["pit"].is_null(), "{high}");
    assert!(tail["pit"].is_object(), "{tail}");
    let pa = |b: &Value| b["jet_pa"].as_f64().unwrap();
    assert!(pa(&high) < 0.05 * pa(&tail), "{high} {tail}");
}
