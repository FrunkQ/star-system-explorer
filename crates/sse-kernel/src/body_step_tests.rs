//! BV4: moons step with their planet in the time crate. The kernel names a
//! planet's moons from the one body view whoever wrote the spec, and the one
//! snapshot writer carries them: a swallowed planet's moons are swallowed
//! with it in the kept look-ahead and its write-back.

use crate::sol_tests::{open_sol_with, root, send, SOL};
use sse_chronicle::UniverseTime;
use sse_core::cbor::Value;

#[test]
fn a_swallowed_planets_moon_goes_down_with_it() {
    let time: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root().join("packs/base-time/pack.json")).unwrap(),
    )
    .unwrap();
    let mut k = open_sol_with(&[time], &[]);
    let r = send(
        &mut k,
        serde_json::json!({"op": "resolved_system", "system": SOL}),
    );
    let mut spec = r["spec"].clone();
    let planets = spec["planets"].as_array().unwrap().clone();
    let by_name = |n: &str| {
        planets
            .iter()
            .find(|p| p["name"] == n)
            .unwrap_or_else(|| panic!("{n} in {planets:?}"))
            .clone()
    };
    // The spec read from the facts names each planet's moons (the body view's
    // year rule): the Moon with Earth, Phobos and Deimos with Mars.
    let earth = by_name("Earth");
    let moons = earth["moons"].as_array().expect("Earth's moons");
    assert_eq!(moons.len(), 1, "{moons:?}");
    let moon = moons[0].as_str().unwrap().to_string();
    assert_eq!(by_name("Mars")["moons"].as_array().map(Vec::len), Some(2));
    // A screen's spec names planets only: take the moons off and move Earth in
    // where the red giant reaches it. The kernel names its moon again.
    for p in spec["planets"].as_array_mut().unwrap() {
        p.as_object_mut().unwrap().remove("moons");
        if p["name"] == "Earth" {
            p["a_au"] = serde_json::json!(0.35);
        }
    }
    let la = send(
        &mut k,
        serde_json::json!({"op": "look_ahead", "system": spec, "target_myr": 13000.0}),
    );
    assert_eq!(la["type"], "looked_ahead", "{la}");
    let earth_addr = earth["address"].as_str().unwrap();
    let last = la["snapshots"].as_array().unwrap().last().unwrap().clone();
    let gone = last["planets"]
        .as_array()
        .unwrap()
        .iter()
        .find(|p| p["address"] == earth_addr)
        .expect("Earth's snapshot, matched by address")
        .clone();
    assert_eq!(gone["engulfed"], true, "{gone}");
    let c = send(
        &mut k,
        serde_json::json!({"op": "commit_look_ahead", "branch": la["branch"], "write_back": true}),
    );
    assert_eq!(c["type"], "committed", "{c}");
    let u = k.universe.as_ref().unwrap();
    let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
    let moon_row = &st.facts[&moon.parse::<sse_core::Address>().unwrap()];
    assert_eq!(
        moon_row.get("body.engulfed"),
        Some(&Value::Bool(true)),
        "the Moon went down with Earth"
    );
    // Mars kept its orbit, and its moons are not written.
    let mars_moon: sse_core::Address = by_name("Mars")["moons"][0]
        .as_str()
        .unwrap()
        .parse()
        .unwrap();
    assert_ne!(
        st.facts[&mars_moon].get("body.engulfed"),
        Some(&Value::Bool(true))
    );
}
