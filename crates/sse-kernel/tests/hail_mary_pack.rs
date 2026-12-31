//! The Hail Mary fan pack (`store-packs/hail-mary`, built by `scripts/build-hail-mary-pack.py`) loads over the base
//! packs, its two ships are summed by the kernel's blocks, and its fuel is worth its whole mass.

use serde_json::{json, Value as J};
use sse_kernel::Kernel;
use std::path::PathBuf;

fn read(rel: &str) -> J {
    let p = PathBuf::from(env!("CARGO_MANIFEST_DIR"))
        .join("../..")
        .join(rel);
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn stacked() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [
            read("packs/base-reference/pack.json"),
            read("packs/base-tech/pack.json"),
            read("packs/base-parts/pack.json"),
            read("store-packs/hail-mary/pack.json")
        ]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

/// Nose to tail, m: each part at its own length or its palette part's, in front of, behind or beside the one it is on.
fn length_m(id: &str) -> f64 {
    let hm = read("store-packs/hail-mary/pack.json");
    let base = read("packs/base-parts/pack.json");
    let all = |p: &J| {
        p["provides"]["other"]["palette"]["parts"]
            .as_array()
            .unwrap()
            .clone()
    };
    let palette = [all(&hm), all(&base)].concat();
    let designs = hm["provides"]["other"]["designs"].as_array().unwrap();
    let d = designs.iter().find(|d| d["id"] == id).unwrap();
    // Each part's stern and nose, by its key.
    let mut at: std::collections::BTreeMap<String, (f64, f64)> = Default::default();
    for p in d["made"]["build"]["parts"].as_array().unwrap() {
        let long = p["length_m"].as_f64().unwrap_or_else(|| {
            let of = palette.iter().find(|x| x["id"] == p["part"]).unwrap();
            of["shape"]["length_m"].as_f64().unwrap()
        });
        let stern = match (p["on"].as_str().map(|k| at[k]), p["place"].as_str()) {
            (None, _) => 0.0,
            (Some((_, nose)), Some("front")) => nose,
            (Some((stern, _)), Some("behind")) => stern - long,
            (Some((a, b)), _) => a + p["along"].as_f64().unwrap_or(0.5) * (b - a) - long / 2.0,
        };
        at.insert(p["key"].as_str().unwrap().into(), (stern, stern + long));
    }
    at.values().map(|x| x.1).fold(f64::MIN, f64::max)
        - at.values().map(|x| x.0).fold(f64::MAX, f64::min)
}

#[test]
fn the_set_reads_and_its_ships_are_summed() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "check_set", "pack": read("store-packs/hail-mary/pack.json")}),
    );
    assert_eq!(r["type"], "set_checked", "{r}");
    assert_eq!(r["check"]["problems"], json!([]));
    for (id, metres, dry, crew) in [
        ("fan.hail-mary.hail-mary", 47.0, 90.0..110.0, 3),
        // The film's rods, not the book's 139 m.
        ("fan.hail-mary.blip-a", 303.3, 3100.0..3400.0, 23),
    ] {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{id}: {r}");
        let s = &r["sums"];
        assert_eq!(s["totals"]["gaps"], json!([]), "{id}");
        let rec = &s["record"];
        assert!(dry.contains(&rec["dry_t"].as_f64().unwrap()), "{id}: {rec}");
        // The book's push, held with every tank full.
        assert!(
            (rec["accel_g"].as_f64().unwrap() / 1.5 - 1.0).abs() < 0.03,
            "{id}: {rec}"
        );
        assert_eq!(rec["crew"], crew);
        let long = length_m(id);
        assert!((long - metres).abs() < 0.6, "{id}: {long} m");
    }
}

/// The kernel with the pack's own `id` system entered, as Make a system enters it.
fn entered(id: &str) -> (Kernel, String) {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "home", "seed": "hail mary"}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let hm = read("store-packs/hail-mary/pack.json");
    let sheet = &hm["provides"]["other"]["systems"][id];
    let at = format!("u:home/sys:{}", id.replace('_', "-"));
    let r = ask(
        &mut k,
        json!({"op": "enter_sheet", "system": at, "title": sheet["title"], "pack": "fan.hail-mary", "id": id,
            "sheet": sheet, "evidence": "authored", "apply": true}),
    );
    assert_eq!(r["type"], "sheet_entered", "{r}");
    (k, at)
}

/// The Hail Mary's own trip (VS4): 235 days of burn aboard, so by her parts alone she is a ship that can cross between
/// stars, and with three aboard her limit stays the crew's.
#[test]
fn the_hail_mary_can_hold_her_burn() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.hail-mary.hail-mary"}),
    );
    let (rec, sums) = (&r["sums"]["record"], &r["sums"]);
    assert_eq!(rec["sustained"], true, "{rec}");
    assert_eq!(rec["g_limit"], 3.0, "{rec}");
    let days = sums["needs"]["drive"]["burn_s"].as_f64().unwrap() / 86_400.0;
    assert!((230.0..240.0).contains(&days), "{days}");
    assert!(sums["short_burns"].is_null(), "{}", sums["short_burns"]);
}

/// Her own trip, planned with the figures her parts give and nothing set by hand (VS4).
#[test]
fn her_own_parts_take_her_to_tau_ceti() {
    let sums = |id: &str| {
        let r = ask(&mut stacked(), json!({"op": "ship_sums", "design": id}));
        r["sums"]["record"].clone()
    };
    let (mut k, tau) = entered("tau_ceti");
    let sol = "u:home/sys:sol";
    let r = ask(
        &mut k,
        json!({"op": "enter_sheet", "system": sol, "title": "Solar System", "pack": "test", "id": "sol", "apply": true}),
    );
    assert_eq!(r["type"], "sheet_entered", "{r}");
    // Years at home and aboard, from the rocket sums with the usual reserve kept: both must coast part of the way.
    for (id, from, to, home, aboard) in [
        ("fan.hail-mary.hail-mary", sol, tau.as_str(), 15.3, 9.3),
        ("fan.hail-mary.beetle", tau.as_str(), sol, 15.5, 10.0),
    ] {
        let r = ask(
            &mut k,
            json!({"op": "plan_voyage", "from": from, "to": to, "ship": sums(id)}),
        );
        assert_eq!(r["type"], "voyage_planned", "{id}: {r}");
        let v = &r["voyage"]["voyage"];
        let years = |k: &str| v[k].as_f64().unwrap() / 365.25;
        assert!((years("home_days") - home).abs() < 0.2, "{id}: {v}");
        assert!((years("ship_days") - aboard).abs() < 0.2, "{id}: {v}");
    }
}

/// One beetle: the book's fuel and 500 g, and light enough empty to reach 0.93 of light speed and stop again.
#[test]
fn a_beetle_gets_home() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.hail-mary.beetle"}),
    );
    assert_eq!(r["type"], "ship_sums_are", "{r}");
    let rec = &r["sums"]["record"];
    let dry = rec["dry_t"].as_f64().unwrap() * 1000.0;
    assert!((4.0..=4.75).contains(&dry), "{rec}");
    let g = rec["accel_g"].as_f64().unwrap();
    assert!((g / 500.0 - 1.0).abs() < 0.03, "{rec}");
    // Nobody aboard to spare (VS4): her limit is what her joints are built for, not a crew's 3 g.
    let limit = rec["g_limit"].as_f64().unwrap();
    assert!(limit > 480.0 && limit >= g * 0.999, "{rec}");
    assert_eq!(rec["sustained"], true, "{rec}");
}

/// Both systems enter whole and last by the kernel's own checks (each has one pair worth watching, as Mercury is at
/// home: Tau Ceti g and h for h's stretched path, Threeworld for being so small), and no world this pack invents pulls its star by more
/// than 0.8 m/s, about what the claimed planets do: it could be there and not have been seen.
#[test]
fn the_systems_enter_and_last() {
    let ours = ["Shepherd", "Planet Two", "Threeworld", "Planet Four"];
    for (id, planets, moons) in [("tau_ceti", 5, 3), ("40_eridani", 4, 2)] {
        let (mut k, at) = entered(id);
        let r = ask(
            &mut k,
            json!({"op": "orbit_stability", "system": at, "at_s": 0}),
        );
        let doubts: Vec<&J> = r["checks"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|c| c["level"] != 0)
            .map(|c| &c["says"])
            .collect();
        assert_eq!(r["verdict"], "watch", "{id}: {doubts:?}");
        assert_eq!(doubts.len(), 1, "{id}: {doubts:?}");

        let r = ask(&mut k, json!({"op": "resolved_system", "system": at}));
        assert_eq!(r["type"], "system_resolved", "{r}");
        let facts: Vec<&J> = r["facts"].as_object().unwrap().values().collect();
        let count = |kind: &str| facts.iter().filter(|f| f["body.kind"] == kind).count();
        assert_eq!((count("planet"), count("moon")), (planets, moons), "{id}");
        let n = |f: &J, key: &str| f[key].as_f64().unwrap_or_else(|| panic!("{key}: {f}"));
        let star = facts
            .iter()
            .find(|f| f["body.kind"] == "star" && f["orbit.host"].is_null())
            .map(|f| n(f, "body.mass"))
            .unwrap();
        for f in &facts {
            if ours.iter().any(|o| f["name"] == *o) {
                let a = n(f, "orbit.semi_major_axis");
                let pull = n(f, "body.mass") / star * (6.6743e-11 * star / a).sqrt();
                assert!(pull < 0.8, "{} pulls {pull} m/s", f["name"]);
            }
        }
    }
}

/// A hull section narrowed at one end weighs by its own smaller skin, and leaning it over changes nothing.
#[test]
fn a_tapered_section_weighs_by_its_skin() {
    let mut k = stacked();
    let mut dry = |more: J| {
        let mut p = json!({"key": "a", "part": "hull-section", "length_m": 10.0, "radius_m": 2.0});
        p.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        let build = json!({"format": "sse.build/1", "name": "one", "parts": [p]});
        let r = ask(&mut k, json!({"op": "ship_sums", "build": build}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        r["sums"]["totals"]["dry_t"].as_f64().unwrap()
    };
    let (full, cone) = (dry(json!({})), dry(json!({"ends": [0.0, 1.0]})));
    // A closed cylinder's skin against a closed cone's.
    let pi = core::f64::consts::PI;
    let want = (pi * 2.0 * 104f64.sqrt() + pi * 4.0) / (2.0 * pi * 2.0 * 10.0 + 2.0 * pi * 4.0);
    assert!((cone / full - want).abs() < 1e-6, "{cone} of {full}");
    assert_eq!(dry(json!({"ends": [0.0, 1.0], "lean_m": 1.5})), cone);
    // A tank does not taper, so asking it to changes nothing.
    assert_eq!(
        dry(json!({"part": "tank-4m", "ends": [0.0, 1.0]})),
        dry(json!({"part": "tank-4m"}))
    );
}

/// The book's readout: 104 m from end to end of the turn, one g at the crew.
#[test]
fn the_hail_mary_turns_for_one_g() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.hail-mary.hail-mary"}),
    );
    let states = r["sums"]["states"].as_array().expect("states").clone();
    assert_eq!(states.len(), 5);
    // The last lets her sampler down on its chain: ten kilometres, as the book has it (HL1).
    assert_eq!(
        states[4]["let_out"],
        json!([{"m": 10_000.0, "mount": "sampler"}])
    );
    assert_eq!(states[3]["poses"]["joint"], "across");
    let g = states[3]["spin"]["decks"][0]["felt_g"].as_f64().unwrap();
    assert!((g - 1.0).abs() < 0.03, "{g}");
}

/// Side by side, each ship turns about its own middle on one line: the Hail Mary's crew feels just what it feels when she
/// turns alone, however heavy her neighbour, and joining the tube changes nothing.
#[test]
fn the_two_side_by_side_turn_for_one_g() {
    let mut k = stacked();
    let mut states = |id: &str| {
        let r = ask(&mut k, json!({"op": "ship_sums", "design": id}));
        assert_eq!(r["type"], "ship_sums_are", "{r}");
        r["sums"]["states"].clone()
    };
    let (alone, pair) = (
        states("fan.hail-mary.hail-mary"),
        states("fan.hail-mary.side-by-side"),
    );
    let felt = |s: &J| s["spin"]["decks"][0]["felt_g"].as_f64().unwrap();
    for s in [&pair[1], &pair[2]] {
        assert_eq!(s["mounts"]["joint"], alone[3]["mounts"]["joint"]);
        let g = felt(s);
        assert!((g - 1.0).abs() < 0.03, "{g}: {s}");
        assert!((g - felt(&alone[3])).abs() < 0.01, "{g}: {s}");
    }
}

/// An uncrewed ship's engines push her harder as her tanks empty, and her joints are built for that too, so her limit
/// is never below it: the Beetle, 27 parts fuel to one of ship, takes 28 times her full push when light (VS4).
#[test]
fn an_uncrewed_ships_limit_covers_her_engines_when_light() {
    let mut k = stacked();
    let r = ask(
        &mut k,
        json!({"op": "ship_sums", "design": "fan.hail-mary.beetle"}),
    );
    let rec = &r["sums"]["record"];
    let of = |f: &str| rec[f].as_f64().unwrap();
    let light = of("accel_g") * of("wet_t") / of("dry_t");
    assert!(light > 2.0 * of("accel_g"), "{rec}");
    assert!((of("g_limit") / light - 1.0).abs() < 1e-6, "{light} {rec}");
    // And her sums say what that figure is worth: her joints are taken to be built for her
    // engine, and those ahead of her tank carry the same full or dry.
    let says = r["sums"]["limit_says"].as_str().unwrap();
    assert!(
        says.contains("13992.0 g with dry tanks and 13992.0 g with full"),
        "{says}"
    );
    assert!(
        says.contains("Her engines set this, not her metal"),
        "{says}"
    );
}
