//! A craft at a moon (AT5): placed where the chart draws that moon, any moon of any world, and told as each audience
//! knows it, while no voyage is planned any differently.
use serde_json::{json, Value as J};
use std::path::PathBuf;

const DAY: i64 = 86_400;

fn send(k: &mut crate::Kernel, req: J) -> J {
    serde_json::from_str(&k.handle_json(&req.to_string())).unwrap()
}

fn kernel() -> crate::Kernel {
    let root = PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let mut k = crate::Kernel::new();
    let views: J = serde_json::from_str(
        &std::fs::read_to_string(
            root.join("packages/shell/src/documents/kestrel.player-data.pack.json"),
        )
        .unwrap(),
    )
    .unwrap();
    let r = send(
        &mut k,
        json!({"op":"load_stack","packs":[packs["rpg-templates"], views]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        json!({"op":"open_universe","id":"kestrel","seed":"k"}),
    );
    k
}

fn v3(v: &J) -> [f64; 3] {
    [0, 1, 2].map(|i| v[i].as_f64().unwrap_or_else(|| panic!("a place: {v}")))
}
fn sub(a: [f64; 3], b: [f64; 3]) -> [f64; 3] {
    [0, 1, 2].map(|i| a[i] - b[i])
}
fn norm(a: [f64; 3]) -> f64 {
    a.iter().map(|x| x * x).sum::<f64>().sqrt()
}

/// The imported Solar System, which holds Earth's moon and others.
fn sol(k: &mut crate::Kernel) -> String {
    let r = send(
        k,
        json!({"op":"adopt","import_v3":include_str!("../../../tests/fixtures/v3/synthetic-sol.json")}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    "u:kestrel/sys:@sn-sol".into()
}

/// A craft put in a round orbit of `a_m` about `around`.
fn put(k: &mut crate::Kernel, around: &str, name: &str, a_m: f64) -> String {
    put_under(k, around, around, name, a_m)
}

fn put_under(k: &mut crate::Kernel, under: &str, around: &str, name: &str, a_m: f64) -> String {
    let c = send(
        k,
        json!({"op":"create","template":"freighter","under":under,"name":name,"at_s":0}),
    );
    let c = c["address"]
        .as_str()
        .unwrap_or_else(|| panic!("{c}"))
        .to_string();
    let r = send(
        k,
        json!({"op":"log_flight","construct":c,"at_s":0,"piece":{"from_s":0,"mark":"authored",
            "state":{"kind":"orbit","around":around,"elements":{"a_m":a_m,"e":0.0,"i_deg":30.0,"node_deg":0.0,"epoch_s":0}}}}),
    );
    assert_eq!(r["type"], "flight_logged", "{r}");
    c
}

fn ship(k: &mut crate::Kernel, sys: &str, c: &str, at_s: i64, audience: &str) -> J {
    let r = send(
        k,
        json!({"op":"ships_at","at_s":at_s,"system":sys,"audience":audience}),
    );
    r["ships"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"))
        .iter()
        .find(|s| s["construct"] == c)
        .cloned()
        .unwrap_or(J::Null)
}

/// Every body of the system with its host, as the chart places them at `at_s`.
fn chart(k: &mut crate::Kernel, sys: &str, at_s: i64) -> Vec<J> {
    let r = send(k, json!({"op":"orbits_at","system":sys,"at_s":[at_s]}));
    r["bodies"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"))
        .clone()
}

#[test]
fn a_craft_round_any_moon_is_beside_that_moon() {
    let mut k = kernel();
    let sys = sol(&mut k);
    let at0 = chart(&mut k, &sys, 0);
    let worlds: Vec<String> = at0
        .iter()
        .filter(|b| b["parent"].as_str().is_some_and(|p| p.contains("/body:")))
        .map(|b| b["address"].as_str().unwrap().to_string())
        .collect();
    assert!(!worlds.is_empty(), "the save has moons: {at0:?}");
    for moon in worlds {
        let c = put(&mut k, &moon, "Lookout", 5.0e6);
        for t in [0, 9 * DAY + 7, 400 * DAY] {
            let s = ship(&mut k, &sys, &c, t, "gm");
            assert_eq!(s["with"], moon.as_str(), "{s}");
            assert!(s["stood_in"].is_null(), "{s}");
            let near = v3(&s["near"]["r_m"]);
            assert!((norm(near) / 5.0e6 - 1.0).abs() < 1e-3, "{moon}: {s}");
            // Its place less its place about the moon is the moon's, as far from its planet as the chart has it.
            let on_chart = chart(&mut k, &sys, t)
                .into_iter()
                .find(|b| b["address"] == moon.as_str())
                .unwrap();
            let host = on_chart["parent"].as_str().unwrap().to_string();
            let p = put(&mut k, &host, "Neighbour", 1.0e8);
            let n = ship(&mut k, &sys, &p, t, "gm");
            let planet = sub(v3(&n["r_m"]), v3(&n["near"]["r_m"]));
            let got = sub(sub(v3(&s["r_m"]), near), planet);
            let want = v3(&on_chart["at"][0]["r_m"]);
            assert!(
                norm(sub(got, want)) < 100.0,
                "{moon} at {t}: {got:?} for {want:?}"
            );
            // It goes round at the moon's own pull, which is not its planet's: v² r is the same at every date.
            let v = norm(v3(&s["near"]["v_m_s"]));
            let mass = send(&mut k, json!({"op":"resolved_system","system":sys}));
            let kg = mass["facts"][moon.as_str()]["body.mass"]
                .as_f64()
                .unwrap_or_else(|| panic!("{}", mass["facts"][moon.as_str()]));
            assert!((v * v * norm(near) / (6.6743e-11 * kg) - 1.0).abs() < 0.01);
        }
    }
}

#[test]
fn its_card_names_the_moon() {
    let mut k = kernel();
    let sys = sol(&mut k);
    let moon = format!("{sys}/body:@moon");
    let c = put(&mut k, &moon, "Lookout", 2.0e6);
    let s = ship(&mut k, &sys, &c, 50, "gm");
    assert_eq!(s["words"], "in orbit around the Moon", "{s}");
}

#[test]
fn a_moon_kept_secret_is_not_named_to_those_who_do_not_know_it() {
    let mut k = kernel();
    let sys = sol(&mut k);
    let moon = format!("{sys}/body:@moon");
    let earth = chart(&mut k, &sys, 0)
        .iter()
        .find(|b| b["address"] == moon.as_str())
        .map(|b| b["parent"].as_str().unwrap().to_string())
        .unwrap();
    let c = put_under(&mut k, &sys, &moon, "Lookout", 2.0e6);
    let knows = |k: &mut crate::Kernel, who: &str, what: &str, landmark: &str| {
        let r = send(
            k,
            json!({"op":"set_known","audience":who,"address":what,"landmark":landmark,"at_s":0}),
        );
        assert_eq!(r["type"], "known_set", "{r}");
    };
    for who in ["crew", "spies"] {
        knows(&mut k, who, &earth, "known");
        knows(&mut k, who, &c, "known");
    }
    knows(&mut k, "crew", &moon, "gm_only");
    knows(&mut k, "spies", &moon, "known");
    let gm = ship(&mut k, &sys, &c, 50, "gm");
    let spies = ship(&mut k, &sys, &c, 50, "spies");
    assert_eq!(spies["words"], gm["words"], "{spies}");
    assert_eq!(spies["near"], gm["near"], "{spies}");
    let crew = ship(&mut k, &sys, &c, 50, "crew");
    assert_eq!(crew["words"], "in orbit around Earth", "{crew}");
    assert_eq!(crew["with"], earth.as_str(), "{crew}");
    assert!(!crew.to_string().to_lowercase().contains("moon"), "{crew}");
    assert!(
        crew["near"].is_object(),
        "it can still be looked at: {crew}"
    );
}
