//! TF3: other galaxies' supernovae, kilonovae and gamma-ray bursts, from their
//! own histories, for Galaxies nearby and the web.

use crate::Kernel;
use serde_json::{json, Value};

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn open(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": seed, "seed": seed}),
    );
    assert!(r["type"] != "error", "{r}");
    k
}

fn read(k: &mut Kernel, ask: Value) -> Value {
    let r = send(k, ask);
    assert_eq!(r["type"], "cell_events_read", "{r}");
    r["events"].clone()
}

#[test]
fn tf3_a_cell_s_galaxies_flash_from_their_own_histories() {
    let mut k = open("tf3a");
    let home = send(&mut k, json!({"op": "home_galaxy"}))["home"].clone();
    let cell = home["cell"].clone();
    let now = 13_790.0;
    let a = read(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": now, "to_myr": now + 0.001, "min_mass_msun": 1.0e11}),
    );
    let gals = a["galaxies"].as_array().unwrap();
    assert!(gals.len() > 2, "{}", gals.len());
    // Home is named and left to read_galaxy_events.
    let h = gals
        .iter()
        .find(|g| g["home"] == true)
        .expect("home is in its own cell");
    assert_eq!(h["address"], home["halo"]);
    assert!(a["events"]
        .as_array()
        .unwrap()
        .iter()
        .all(|e| e["galaxy"] != home["halo"]));
    // A star-forming Milky-Way-sized galaxy: core collapse about one to a few per
    // century, type Ia a few times fewer, kilonovae rarer still (Li et al. 2011;
    // Abbott et al. 2023); a burst aimed anywhere far rarer.
    let hr = &h["rate_per_myr"];
    let cc = hr["core_collapse"].as_f64().unwrap() / 1.0e4;
    let ia = hr["type_ia"].as_f64().unwrap() / 1.0e4;
    let kn = hr["kilonova"].as_f64().unwrap() / 1.0e4;
    let grb = hr["gamma_ray_burst"].as_f64().unwrap() / 1.0e4;
    eprintln!("home one-zone per century: cc {cc:.3} ia {ia:.3} kn {kn:.2e} grb {grb:.2e}");
    assert!(cc > 0.2 && cc < 10.0, "{cc}");
    assert!(ia > 0.05 && ia < cc, "{ia}");
    assert!(kn > 0.0 && kn < ia / 10.0, "{kn}");
    assert!(grb > 0.0 && grb < cc / 100.0, "{grb}");
    // Counts follow the expectation: 1,000 years of the cell.
    let n = a["events"].as_array().unwrap().len() as f64;
    let e = a["expected_total"].as_f64().unwrap();
    eprintln!("events {n} against {e:.1}");
    assert!((n - e).abs() < 5.0 * e.sqrt() + 3.0, "{n} against {e}");
    // Every event sits in a galaxy of the list, inside a few disc scale lengths.
    for ev in a["events"].as_array().unwrap() {
        let g = gals.iter().find(|g| g["address"] == ev["galaxy"]).unwrap();
        let rd = g["disc_kpc"].as_f64().unwrap().max(0.1);
        let o: [f64; 3] = serde_json::from_value(ev["offset_kpc"].clone()).unwrap();
        let r = sse_core::math::sqrt(o[0] * o[0] + o[1] * o[1] + o[2] * o[2]);
        assert!(r < 25.0 * rd, "{r} against rd {rd}");
        let tm = ev["t_myr"].as_f64().unwrap();
        assert!(tm >= now && tm < now + 0.001);
    }
    // Any window gives the same events: two halves read apart are the whole.
    let b1 = read(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": now, "to_myr": now + 0.0004, "min_mass_msun": 1.0e11}),
    );
    let b2 = read(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": now + 0.0004, "to_myr": now + 0.001, "min_mass_msun": 1.0e11}),
    );
    let ids = |v: &Value| {
        let mut x: Vec<String> = v["events"]
            .as_array()
            .unwrap()
            .iter()
            .map(|e| format!("{}|{}", e["galaxy"], e["id"]))
            .collect();
        x.sort();
        x
    };
    let mut halves = ids(&b1);
    halves.extend(ids(&b2));
    halves.sort();
    assert_eq!(halves, ids(&a));
    // Asking for bursts alone gives the same bursts.
    let g = read(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": now, "to_myr": now + 0.001, "min_mass_msun": 1.0e11, "kinds": ["gamma_ray_burst"]}),
    );
    let bursts: Vec<&Value> = a["events"]
        .as_array()
        .unwrap()
        .iter()
        .filter(|e| e["kind"] == "gamma_ray_burst")
        .collect();
    assert_eq!(g["events"].as_array().unwrap().len(), bursts.len());
}

#[test]
fn tf3_bursts_toward_home_are_the_jets_that_point_at_it() {
    let mut k = open("tf3b");
    let home = send(&mut k, json!({"op": "home_galaxy"}))["home"].clone();
    let cell = home["cell"].clone();
    // Bursts alone over 200 Myr: thousands of them, a few in a hundred aimed home
    // (both jets of 5 degrees cover 1 - cos 5 deg, about 0.38 per cent of the sky).
    let r = read(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": 13_500.0, "to_myr": 13_700.0, "min_mass_msun": 1.0e11, "kinds": ["gamma_ray_burst"], "limit": 200000}),
    );
    assert_eq!(r["too_many"], false, "{}", r["expected_total"]);
    let ev = r["events"].as_array().unwrap();
    let aimed: Vec<&Value> = ev.iter().filter(|e| e.get("toward").is_some()).collect();
    let share = aimed.len() as f64 / ev.len() as f64;
    eprintln!(
        "{} bursts, {} toward home ({share:.4})",
        ev.len(),
        aimed.len()
    );
    assert!(ev.len() > 2000, "{}", ev.len());
    assert!(share > 0.0015 && share < 0.008, "{share}");
    for e in &aimed {
        assert_eq!(e["shows_as"], "gamma_ray_burst");
        let to = &e["toward"][0];
        assert_eq!(to["system"], "home");
        assert_eq!(to["harmful"], false);
        let late = to["arrives_myr"].as_f64().unwrap() - e["t_myr"].as_f64().unwrap();
        let d = to["distance_mpc"].as_f64().unwrap();
        assert!(
            (late - 3.2616 * d).abs() < 1.0e-3 * late.max(1.0),
            "{late} for {d} Mpc"
        );
    }
    assert!(ev
        .iter()
        .filter(|e| e.get("toward").is_none())
        .all(|e| e["shows_as"] == "core_collapse"));
    // A window too full gives counts alone.
    let full = read(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": 13_000.0, "to_myr": 13_700.0, "min_mass_msun": 1.0e11}),
    );
    assert_eq!(full["too_many"], true);
    assert!(full["events"].as_array().unwrap().is_empty());
    // Backwards windows and unknown kinds are refused.
    let bad = send(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": 10.0, "to_myr": 5.0}),
    );
    assert_eq!(bad["type"], "error");
    let bad = send(
        &mut k,
        json!({"op": "read_cell_events", "cell": cell, "from_myr": 1.0, "to_myr": 5.0, "kinds": ["nova"]}),
    );
    assert_eq!(bad["type"], "error");
}
