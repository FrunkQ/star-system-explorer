//! A craft of a pack's logs going round a world is one of a count there, unless it is the one followed (`ships_at`
//! `follow`): then it is told by itself, with where it is about its world, and so can be drawn there.

use crate::sol_tests::{open_sol, root, send, SOL};
use serde_json::{json, Value as J};

const SHIP: &str = "starship-flight-16";

#[test]
fn the_one_followed_is_told_beside_its_world() {
    let mut k = open_sol(&[]);
    let text = |n: &str| {
        std::fs::read_to_string(root().join(format!("store-packs/sol-today/logs/{n}.json")))
            .unwrap()
    };
    let logs: Vec<J> = [SHIP, "departed/voyager-1"]
        .map(|n| serde_json::from_str(&text(n)).unwrap())
        .into();
    let r = send(
        &mut k,
        json!({"op":"hold_flights","source":"history","system":SOL,"logs":logs,"count_from":"present"}),
    );
    assert_eq!(r["held"], 2, "{r}");
    let at_s = crate::clock::present_s() + 851_170_000;
    let mut read = |follow: Option<&str>| {
        let mut q = json!({"op":"ships_at","at_s":at_s,"system":SOL});
        if let Some(f) = follow {
            q["follow"] = f.into();
        }
        send(&mut k, q)
    };
    let named = |r: &J| -> Vec<String> {
        r["ships"]
            .as_array()
            .unwrap()
            .iter()
            .map(|s| s["construct"].as_str().unwrap().into())
            .collect()
    };
    let plain = read(None);
    assert!(!named(&plain).contains(&SHIP.to_string()), "{plain}");
    assert_eq!(plain["gathered"][0]["count"], 1, "{plain}");

    let r = read(Some(SHIP));
    assert_eq!(r["gathered"], json!([]), "told once, not counted as well");
    let s = r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["construct"] == SHIP)
        .unwrap_or_else(|| panic!("{r}"));
    assert!(s["near"]["with"].as_str().unwrap().starts_with(SOL), "{s}");
    let far = |v: &J| {
        (0..3)
            .map(|i| v[i].as_f64().unwrap() * v[i].as_f64().unwrap())
            .sum::<f64>()
            .sqrt()
    };
    // 264 by 275 km up (GCAT), about 7.74 km/s.
    let up = far(&s["near"]["r_m"]) / 1000.0 - 6378.0;
    assert!((255.0..285.0).contains(&up), "{up} km up");
    let v = far(&s["near"]["v_m_s"]);
    assert!((7_700.0..7_800.0).contains(&v), "{v} m/s");

    // Following another, or one that is not here, changes nothing.
    for other in ["voyager-1", "nobody"] {
        assert_eq!(read(Some(other))["gathered"], plain["gathered"]);
    }
}
