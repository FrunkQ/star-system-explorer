//! A day somebody set by hand is the world's day, however close its star: the
//! climate, the ground and the page all keep it, and the page says how soon
//! tides would lock it. (A user's SSE3 world 0.11 AU out with an 8.8 hour day,
//! set free by hand, came in with an endless day side, 30 Dec 2026.)

use serde_json::{json, Value};

const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

/// Synthetic Sol with Earth 0.12 AU out, `day_h` long, and the marks SSE3
/// keeps on its day.
fn near_earth(day_h: f64, marks: &[&str]) -> (crate::Kernel, String, String) {
    let mut d: Value = serde_json::from_str(SOL).unwrap();
    let e = &mut d["systems"][0]["system"]["nodes"][1];
    let a: f64 = 0.12;
    e["orbit"]["elements"]["a_AU"] = json!(a);
    e["orbit"]["n_rad_per_s"] = json!(1.99098659e-07 / (a * a * a).sqrt());
    e["rotation_period_hours"] = json!(day_h);
    for m in marks {
        e[*m] = json!(true);
    }
    e.as_object_mut().unwrap().remove("equilibriumTempK");
    let mut k = crate::Kernel::new();
    let open = json!({"op": "open_universe", "id": "day", "seed": "day"});
    send(&mut k, open);
    let r = send(&mut k, json!({"op": "adopt", "import_v3": d.to_string()}));
    assert_eq!(r["type"], "adopted", "{r}");
    let sys = r["systems"][0].as_str().unwrap().to_string();
    let earth = format!("{sys}/body:@earth");
    (k, sys, earth)
}

/// Whether it is locked, how long the tides would take where a set day is kept,
/// s, and the climate's own turn, hours.
fn turning(k: &mut crate::Kernel, sys: &str, earth: &str) -> (bool, Option<f64>, f64) {
    let r = send(k, json!({"op": "resolved_system", "system": sys}));
    let all = r["surfaces"].as_array().unwrap();
    let one = all.iter().find(|s| s["address"] == json!(earth)).unwrap();
    let w = send(
        k,
        json!({"op": "weather", "want": "climate", "system": sys, "body": earth}),
    );
    let c = &w["data"]["core"]["conditions"];
    assert_eq!(c["star_locked"], one["locked"], "{c}");
    assert_eq!(r["facts"][earth]["spin.host_locked"], one["locked"]);
    (
        one["locked"].as_bool().unwrap(),
        one["held_from_lock_s"].as_f64(),
        c["rotation_hours"].as_f64().unwrap(),
    )
}

#[test]
fn a_day_the_gm_set_in_sse3_is_kept_however_close_the_star() {
    let (mut k, sys, earth) = near_earth(8.8, &["tidalLockManual"]);
    let (locked, tides, turn) = turning(&mut k, &sys, &earth);
    assert!(!locked);
    assert!(tides.is_some_and(|t| t > 0.0 && t < 3.0e16), "{tides:?} s");
    assert!((turn - 8.8).abs() < 1e-9, "{turn} h");
}

/// A day SSE3 drew itself is nobody's word, and one its GM set to the lock is
/// the lock: the tides speak for both, as before.
#[test]
fn a_day_sse3_drew_or_locked_itself_answers_to_the_tides() {
    for marks in [&[][..], &["tidalLockManual", "tidallyLocked"][..]] {
        let (mut k, sys, earth) = near_earth(8.8, marks);
        let (locked, tides, turn) = turning(&mut k, &sys, &earth);
        assert!(locked, "{marks:?}");
        assert_eq!(tides, None);
        assert!(turn > 300.0, "its year, not {turn} h");
    }
}

/// The same for a day typed in SSE4, and Undo's old value back is still one set
/// by hand.
#[test]
fn a_day_typed_here_is_kept_and_one_set_to_the_year_locks() {
    let (mut k, sys, earth) = near_earth(8.8, &[]);
    assert!(turning(&mut k, &sys, &earth).0);
    let year_s = turning(&mut k, &sys, &earth).2 * 3600.0;
    let set = |k: &mut crate::Kernel, s: f64| {
        let r = send(
            k,
            json!({"op": "set_authored", "edit": {"address": earth, "field": "body.rotation_period", "value": s, "occurred_at_s": 430_000_000_000_000_000i64, "impossible": false}}),
        );
        assert!(r["type"] != "error", "{r}");
    };
    set(&mut k, 36_000.0);
    let (locked, tides, turn) = turning(&mut k, &sys, &earth);
    assert!(!locked && tides.is_some(), "{tides:?}");
    assert!((turn - 10.0).abs() < 1e-9, "{turn} h");
    set(&mut k, year_s);
    assert!(turning(&mut k, &sys, &earth).0);
}

/// A player's machine works its own climate out from the copy it is sent, so
/// who set the day goes with the day.
#[test]
fn a_players_copy_keeps_the_day_the_gm_set() {
    let (mut k, sys, earth) = near_earth(8.8, &["tidalLockManual"]);
    let pack = crate::sol_tests::root().join("tests/fixtures/packs/tarn-observe.json");
    let pack: Value = serde_json::from_str(&std::fs::read_to_string(pack).unwrap()).unwrap();
    let stack = json!({"op": "load_stack", "packs": [pack]});
    assert_eq!(send(&mut k, stack.clone())["type"], "stack_loaded");
    let known = json!({"op": "set_known", "address": earth, "audience": "everyone", "landmark": "known", "at_s": 0});
    assert_eq!(send(&mut k, known)["type"], "known_set");
    let copy = send(
        &mut k,
        json!({"op": "audience_copy", "audience": "everyone", "grounds": [earth]}),
    );
    assert_eq!(copy["type"], "copy_made", "{copy}");
    let mut screen = crate::Kernel::new();
    send(&mut screen, stack);
    let took = send(
        &mut screen,
        json!({"op": "take_copy", "copy": copy["copy"]}),
    );
    assert_eq!(took["type"], "copy_taken", "{took}");
    let (locked, tides, turn) = turning(&mut screen, &sys, &earth);
    assert!(!locked && tides.is_some(), "{tides:?}");
    assert!((turn - 8.8).abs() < 1e-9, "{turn} h");
}
