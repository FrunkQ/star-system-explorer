//! `read_light_curve` (XO19): the op agrees with itself at a date, answers
//! dates in any order the same, and says plainly what is wrong with an ask.
use serde_json::{json, Value};

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn delta_cephei() -> Value {
    json!({"address": "u:t/sys:8/star:0", "mass_kg": 8.947844e30, "radius_m": 3.06108e10,
           "luminosity_w": 8.0927e29, "teff_k": 5900, "age_s": 3.0e15, "metallicity_z": 0.0142})
}

#[test]
fn light_now_at_a_date_is_the_sample_at_that_date() {
    let mut k = crate::Kernel::new();
    let t0 = 1_000_000_000_i64;
    let r = send(
        &mut k,
        json!({"op": "read_light_curve", "stars": [delta_cephei()],
        "at_s": t0 + 200_000, "from_s": t0, "to_s": t0 + 400_000, "samples": 3}),
    );
    assert_eq!(r["type"], "light_curve_read", "{r}");
    let one = &r["stars"][0];
    assert_eq!(one["pulsation"]["label"], "classical Cepheid");
    let now = one["now"]["light"].as_f64().unwrap();
    let mid = one["samples"][1]["light"].as_f64().unwrap();
    assert_eq!(now, mid, "the middle sample is the date asked");
    assert_eq!(one["light_now"]["factor"].as_f64().unwrap(), now);
    // Brighter in visible light than in total light at the top of the beat, fainter at the bottom.
    let p = one["light_curve"]["period_s"].as_f64().unwrap();
    // The basic mode at 5.37 days, or the first overtone (period ratio
    // about 0.71) where this star's key draws it (about 3 in 10 keys).
    let d = p / 86400.0;
    assert!(
        (d - 5.37).abs() < 0.15 || (0.68..0.74).contains(&(d / 5.37)),
        "{p}"
    );
    // Dates in any order: ask the three again one at a time, last first.
    for (i, dt) in [(2, 400_000), (0, 0), (1, 200_000)] {
        let q = send(
            &mut k,
            json!({"op": "read_light_curve", "stars": [delta_cephei()], "at_s": t0 + dt}),
        );
        assert_eq!(
            q["stars"][0]["now"]["light"], one["samples"][i]["light"],
            "{dt}"
        );
    }
    // The phase at a date from the reader's rule: frac(t / P + offset).
    let off = one["light_curve"]["phase_offset"].as_f64().unwrap();
    let ph = one["light_curve"]["phase"].as_f64().unwrap();
    let want = ((t0 + 200_000) as f64 / p + off).rem_euclid(1.0);
    assert!((ph - want).abs() < 1e-6, "{ph} against {want}");
}

#[test]
fn a_bad_ask_says_why() {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "read_light_curve", "stars": [delta_cephei()], "samples": 4}),
    );
    assert_eq!(r["code"], "bad_light_curve", "{r}");
    let r = send(
        &mut k,
        json!({"op": "read_light_curve", "stars": [{"address": "u:t/sys:1/star:0", "mass_kg": -1.0, "radius_m": 1.0, "luminosity_w": 1.0, "teff_k": 1.0, "age_s": 1.0}]}),
    );
    assert_eq!(r["code"], "bad_light_curve", "{r}");
}
