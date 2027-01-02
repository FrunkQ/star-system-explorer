//! UB1: every postcard of "Getting up and back again" still shows what its words say. The cards, and what each must
//! show, are in the pack's own `lessons.json`, written by `scripts/build-up-and-back.mjs`.

use crate::any_ship_tests::{hold, pack};
use crate::sol_tests::{open_sol_with, send, SOL};
use serde_json::{json, Value as J};

fn down(k: &mut crate::Kernel, at: &J, lander: &J) -> J {
    let r = send(
        k,
        json!({"op":"plan_descent","system":SOL,"body":format!("{SOL}/{}", at["on"].as_str().unwrap()),"quick":true,
               "at_s":at["at_s"],"lander":lander,"lat_deg":at["lat_deg"],"lon_deg":at["lon_deg"]}),
    );
    assert_eq!(r["type"], "descent_planned", "{}: {r}", at["id"]);
    r["descent"].clone()
}

fn up(k: &mut crate::Kernel, at: &J) -> J {
    let r = send(
        k,
        json!({"op":"plan_ascent","system":SOL,"body":format!("{SOL}/{}", at["on"].as_str().unwrap()),"quick":true,
               "at_s":at["at_s"],"rocket":at["rocket"],"lat_deg":at["lat_deg"],"lon_deg":at["lon_deg"],"heading_deg":90.0}),
    );
    assert_eq!(r["type"], "ascent_planned", "{}: {r}", at["id"]);
    r["ascent"].clone()
}

#[test]
fn every_lesson_shows_what_its_words_say() {
    let held = ["spaceflight-parts", "starship-to-mars-craft"].map(|id| {
        let mut p = pack(&format!("store-packs/{id}/pack.json"));
        hold(&mut p, id);
        p
    });
    let mut k = open_sol_with(&held, &[]);
    let lessons = pack("store-packs/up-and-back/lessons.json");
    let lessons = lessons.as_array().unwrap();
    let mut wrong = Vec::new();
    let mut ships = std::collections::BTreeMap::new();
    for l in lessons {
        let (id, shows) = (l["id"].as_str().unwrap(), &l["shows"]);
        let got = if l["rocket"].is_object() {
            up(&mut k, l)
        } else {
            down(&mut k, l, &json!({"design":l["lander"]}))
        };
        let verdict = got["verdict"].as_str().unwrap();
        println!("{id}: {verdict} {}", got["descent"]["outcome"]);
        if shows["verdict"].as_str().is_some_and(|v| v != verdict)
            || shows["lands"]
                .as_bool()
                .is_some_and(|yes| yes != (verdict == "landed"))
        {
            wrong.push(format!("{id}: {verdict}, not {shows}"));
        }
        ships.insert(id, got["lander"].clone());
        let same = &shows["same_ship"];
        if same.is_object() {
            let mut ship = ships[same["like"].as_str().unwrap()].clone();
            let kg = 1000.0 * same["propellant_t"].as_f64().unwrap();
            let had = ship["engine"]["propellant_kg"].as_f64().unwrap();
            ship["mass_kg"] = json!(ship["mass_kg"].as_f64().unwrap() - had + kg);
            ship["engine"]["propellant_kg"] = json!(kg);
            let v = down(&mut k, l, &ship)["verdict"].clone();
            println!("{id}, {same}: {v}");
            if same["lands"] != (v == "landed") {
                wrong.push(format!("{id}: {v}, not {same}"));
            }
        }
    }
    assert!(wrong.is_empty(), "{}", wrong.join("\n"));
}
