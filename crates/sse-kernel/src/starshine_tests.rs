//! Which of a star's light, size and heat gives way, and that its worlds
//! feel the answer.

use crate::sol_tests::{open_sol, send, SOL};
use crate::Kernel;
use serde_json::{json, Value as J};
use sse_core::math as m;

const LIGHT: &str = "star.luminosity";
const SIZE: &str = "body.radius";
const HEAT: &str = "star.effective_temperature";

fn read(k: &mut Kernel, system: &str) -> J {
    let r = send(k, json!({"op": "resolved_system", "system": system}));
    assert_eq!(r["type"], "system_resolved", "{r}");
    r
}

fn set(k: &mut Kernel, evidence: &str, of: &str, rows: &[(&str, J)]) {
    let edits: Vec<J> = rows
        .iter()
        .map(|(f, v)| json!({"address": of, "field": f, "value": v}))
        .collect();
    let r = send(
        k,
        json!({"op": "set_authored_batch", "occurred_at_s": 0, "evidence": evidence, "edits": edits}),
    );
    assert_eq!(r["type"], "authored", "{r}");
}

fn named(r: &J, name: &str) -> String {
    let facts = r["facts"].as_object().unwrap();
    let found = facts.iter().find(|(_, f)| f["name"] == name);
    found.unwrap_or_else(|| panic!("no {name}")).0.clone()
}

fn num(r: &J, a: &str, k: &str) -> f64 {
    r["facts"][a][k]
        .as_f64()
        .unwrap_or_else(|| panic!("{a} {k}"))
}

fn ground_k(r: &J, a: &str) -> f64 {
    let s = r["surfaces"].as_array().unwrap().iter();
    s.clone().find(|s| s["address"] == a).unwrap()["t_surface_now_k"]
        .as_f64()
        .unwrap()
}

fn near(a: f64, b: f64, within: f64) {
    assert!((a / b - 1.0).abs() < within, "{a} is not {b}");
}

/// Twice the light is 2^(1/4) the temperature, on a world whose temperature
/// was measured and on one worked out; a typed size or heat brings its own
/// light; and the answer says what gave way.
#[test]
fn a_typed_star_reaches_every_catalogued_world() {
    let mut k = open_sol(&[]);
    let before = read(&mut k, SOL);
    let (sun, earth, moon) = (
        named(&before, "Sun"),
        named(&before, "Earth"),
        named(&before, "Moon"),
    );
    assert_eq!(ground_k(&before, &earth), 288.0);
    assert!(before["evidence"][&earth]["planet.surface_temperature"]["scaled_by"].is_null());
    let (l, r, t) = (
        num(&before, &sun, LIGHT),
        num(&before, &sun, SIZE),
        num(&before, &sun, HEAT),
    );
    let warmer = |r: &J, by: f64| {
        near(ground_k(r, &earth), by * 288.0, 1e-3);
        near(ground_k(r, &moon), by * ground_k(&before, &moon), 2e-3);
        let said = &r["evidence"][&earth]["planet.surface_temperature"];
        assert_eq!(said["scaled_by"], json!(["star"]), "{said}");
        assert_eq!(said["was"], 288.0, "{said}");
    };

    set(&mut k, "authored", &sun, &[(LIGHT, (2.0 * l).into())]);
    let now = read(&mut k, SOL);
    warmer(&now, m::pow(2.0, 0.25));
    assert_eq!(num(&now, &sun, HEAT), t, "its colour stays");
    near(num(&now, &sun, SIZE), m::sqrt(2.0) * r, 1e-3);
    let size = &now["evidence"][&sun][SIZE];
    assert_eq!(
        (&size["evidence"], &size["was"]),
        (&json!("derived"), &json!(r))
    );
    assert!(now["evidence"][&sun][LIGHT]["size_and_heat_w"].is_null());

    // The size typed too: the heat is the weakest, and follows.
    set(&mut k, "authored", &sun, &[(SIZE, r.into())]);
    let now = read(&mut k, SOL);
    warmer(&now, m::pow(2.0, 0.25));
    near(num(&now, &sun, HEAT), m::pow(2.0, 0.25) * t, 1e-3);

    // All three typed and apart: nothing gives way, the light rules, and
    // the answer says what size and heat would give.
    set(&mut k, "authored", &sun, &[(HEAT, t.into())]);
    let now = read(&mut k, SOL);
    warmer(&now, m::pow(2.0, 0.25));
    assert_eq!((num(&now, &sun, SIZE), num(&now, &sun, HEAT)), (r, t));
    let beside = now["evidence"][&sun][LIGHT]["size_and_heat_w"].as_f64();
    near(beside.unwrap(), l, 1e-3);
}

/// A typed heat or size alone: the catalogued light gives way.
#[test]
fn a_typed_size_or_heat_makes_the_light_follow() {
    for (field, by, light) in [(HEAT, 1.1, m::pow(1.1, 4.0)), (SIZE, 1.2, 1.44)] {
        let mut k = open_sol(&[]);
        let before = read(&mut k, SOL);
        let (sun, earth) = (named(&before, "Sun"), named(&before, "Earth"));
        let v = by * num(&before, &sun, field);
        set(&mut k, "authored", &sun, &[(field, v.into())]);
        let now = read(&mut k, SOL);
        near(
            num(&now, &sun, LIGHT),
            light * num(&before, &sun, LIGHT),
            1e-3,
        );
        assert_eq!(now["evidence"][&sun][LIGHT]["evidence"], "derived");
        near(ground_k(&now, &earth), 288.0 * m::pow(light, 0.25), 1e-3);
    }
}

/// A temperature the GM typed stays as typed under a brighter star.
#[test]
fn a_typed_temperature_stays() {
    let mut k = open_sol(&[]);
    let before = read(&mut k, SOL);
    let (sun, earth) = (named(&before, "Sun"), named(&before, "Earth"));
    let l = 2.0 * num(&before, &sun, LIGHT);
    let t = "planet.surface_temperature";
    set(&mut k, "authored", &earth, &[(t, 280.0.into())]);
    set(&mut k, "authored", &sun, &[(LIGHT, l.into())]);
    let now = read(&mut k, SOL);
    assert_eq!(ground_k(&now, &earth), 280.0);
    assert!(now["evidence"][&earth][t]["scaled_by"].is_null());
}

/// Catalogued apart, as 40 Eridani A is: the stated light rules and says so.
/// Closer than anyone would tell, it says nothing. A star with no stated
/// light has it worked out.
#[test]
fn catalogued_disagreements_are_said_and_gaps_filled() {
    let mut k = open_sol(&[]);
    let sol = read(&mut k, SOL);
    let sun = named(&sol, "Sun");
    let (l, r, t) = (
        num(&sol, &sun, LIGHT),
        num(&sol, &sun, SIZE),
        num(&sol, &sun, HEAT),
    );
    let mut at = |i: usize, light: Option<f64>| {
        let sys = format!("u:home/sys:test-{i}");
        let star = format!("{sys}/star:0");
        let world = format!("{sys}/body:0");
        let mut rows = vec![
            ("body.kind", json!("star")),
            ("body.mass", sol["facts"][&sun]["body.mass"].clone()),
            (SIZE, r.into()),
            (HEAT, t.into()),
        ];
        rows.extend(light.map(|x| (LIGHT, json!(x))));
        set(&mut k, "catalogued", &sys, &[("system.age", json!(1.4e17))]);
        set(&mut k, "catalogued", &star, &rows);
        set(
            &mut k,
            "catalogued",
            &world,
            &[
                ("body.kind", json!("planet")),
                ("orbit.host", json!(star)),
                ("orbit.semi_major_axis", json!(1.5e11)),
                ("body.mass", json!(6e24)),
                ("body.radius", json!(6.4e6)),
            ],
        );
        let now = read(&mut k, &sys);
        let beside = now["evidence"][&star][LIGHT]["size_and_heat_w"].as_f64();
        (num(&now, &star, LIGHT), beside, ground_k(&now, &world))
    };
    let (filled, said, own_k) = at(0, None);
    near(filled, l, 1e-3);
    assert_eq!(said, None);
    let (kept, said, k_16) = at(1, Some(1.16 * l));
    assert_eq!(kept, 1.16 * l);
    near(said.unwrap(), l, 1e-3);
    near(k_16, m::pow(1.16, 0.25) * own_k, 1e-3);
    assert_eq!(at(2, Some(1.005 * l)).1, None);
}

/// A star the app grew: its worlds follow its life line until its light is
/// stated, then so much more at every date.
#[test]
fn a_typed_light_reaches_grown_worlds() {
    let mut k = open_sol(&[]);
    let sys = "u:home/sys:5";
    let form = json!({"seed": "adopt-31", "system": sys, "star_pins": {"primary_mass": 1.0}});
    let r = send(&mut k, json!({"op": "adopt", "formation": form}));
    assert_eq!(r["type"], "adopted", "{r}");
    let before = read(&mut k, sys);
    let star = named_star(&before);
    let marks = before["evidence"][&star].to_string();
    assert!(!marks.contains("size_and_heat_w") && !marks.contains("sse.star.luminosity"));
    let l = num(&before, &star, LIGHT);
    set(&mut k, "authored", &star, &[(LIGHT, (2.0 * l).into())]);
    let now = read(&mut k, sys);
    let mut warmed = 0;
    for s in before["surfaces"].as_array().unwrap() {
        let a = s["address"].as_str().unwrap();
        let by = ground_k(&now, a) / ground_k(&before, a);
        assert!(by > 0.999, "{a} cooled: {by}");
        warmed += usize::from((by - m::pow(2.0, 0.25)).abs() < 0.02);
    }
    assert!(warmed > 1, "{warmed} worlds felt it");
}

fn named_star(r: &J) -> String {
    let facts = r["facts"].as_object().unwrap();
    let mut stars = facts.iter().filter(|(_, f)| f["body.kind"] == "star");
    stars.next().expect("a star").0.clone()
}

/// Keeping a look-ahead writes how the star changes, not another star: at any
/// date the Sun and its worlds read as they did before it was kept, whether
/// its light is the catalogue's, was typed before, or is typed after.
#[test]
fn a_kept_look_ahead_keeps_a_stated_star() {
    let time = std::fs::read_to_string(crate::sol_tests::root().join("packs/base-time/pack.json"));
    let time: J = serde_json::from_str(&time.unwrap()).unwrap();
    let mut doubled = None;
    for typed in [2.0, 1.0] {
        let mut k = crate::sol_tests::open_sol_with(std::slice::from_ref(&time), &[]);
        let first = read(&mut k, SOL);
        let (sun, earth) = (named(&first, "Sun"), named(&first, "Earth"));
        let l = 2.0 * num(&first, &sun, LIGHT);
        let type_it = |k: &mut Kernel| set(k, "authored", &sun, &[(LIGHT, l.into())]);
        if typed != 1.0 {
            type_it(&mut k);
        }
        let spec = first["spec"].clone();
        let (age, birth) = (
            spec["age_myr"].as_f64().unwrap(),
            whole(&spec["birth_s"]) as f64,
        );
        let myr_s = crate::clock::MYR_S;
        let dates = [1.0, 900.0, 2500.0].map(|d| (birth + (age + d) * myr_s) as i64);
        let looks = |k: &mut Kernel| {
            dates.map(|at| {
                let r = send(
                    k,
                    json!({"op": "resolved_system", "system": SOL, "at_s": at}),
                );
                assert_eq!(r["type"], "system_resolved", "{r}");
                let star = [LIGHT, SIZE, HEAT].map(|f| num(&r, &sun, f));
                (star, num(&r, &earth, "planet.surface_temperature"))
            })
        };
        let before = looks(&mut k);
        let same = |now: [([f64; 3], f64); 3], before: &[([f64; 3], f64); 3]| {
            for ((s, t), (s0, t0)) in now.iter().zip(before) {
                for (a, b) in s.iter().zip(s0) {
                    near(*a, *b, 5e-3);
                }
                near(*t, *t0, 1e-3);
            }
        };
        let la = send(
            &mut k,
            json!({"op": "look_ahead", "system": spec, "target_myr": age + 3000.0}),
        );
        assert_eq!(la["type"], "looked_ahead", "{la}");
        // What it shows is the star that is kept.
        let shown = &la["snapshots"][0]["star"]["luminosity"];
        near(
            shown.as_f64().unwrap() * sse_core::sheet::L_SUN,
            before[0].0[0],
            1e-3,
        );
        let c = send(
            &mut k,
            json!({"op": "commit_look_ahead", "branch": la["branch"], "write_back": true}),
        );
        assert_eq!(c["type"], "committed", "{c}");
        same(looks(&mut k), &before);
        let doubled = doubled.get_or_insert(before);
        if typed == 1.0 {
            type_it(&mut k);
            same(looks(&mut k), doubled);
        }
    }
}

fn whole(v: &J) -> i64 {
    v.as_i64()
        .unwrap_or_else(|| v.as_str().unwrap().parse().unwrap())
}
