//! The For All Mankind timeline pack: every flight log is held, and on chosen days the ships, stations and bases are
//! where the story has them, over the real Solar System the chart draws.

use crate::sol_tests::{open_sol, root, send, SOL};
use serde_json::{json, Value as J};

const TIMELINE: &str = "store-packs/for-all-mankind";

fn read(rel: &str) -> J {
    serde_json::from_str(&std::fs::read_to_string(root().join(rel)).unwrap()).unwrap()
}

/// Seconds from J2000.0 to noon of a Gregorian day.
fn noon(y: i64, m: i64, d: i64) -> i64 {
    let count = |y: i64, m: i64, d: i64| {
        let (y, m) = if m <= 2 { (y - 1, m + 9) } else { (y, m - 3) };
        365 * y + y / 4 - y / 100 + y / 400 + (153 * m + 2) / 5 + d
    };
    (count(y, m, d) - count(2000, 1, 1)) * 86_400
}

const AU: f64 = 1.495_978_707e11;

fn at(k: &mut crate::Kernel, day: i64) -> J {
    let at_s = crate::clock::present_s() + day;
    send(k, json!({"op":"ships_at","at_s":at_s,"system":SOL}))
}

/// Where a craft is, in AU from the Sun: travelling by itself, or where the ships at its world are gathered.
fn place(r: &J, name: &str) -> [f64; 3] {
    let v = r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["name"] == name)
        .or_else(|| {
            let g = r["gathered"].as_array().unwrap();
            g.iter()
                .find(|g| g["names"].as_array().unwrap().iter().any(|n| n == name))
        })
        .unwrap_or_else(|| panic!("no {name}: {r}"));
    std::array::from_fn(|i| v["r_m"][i].as_f64().unwrap() / AU)
}

fn far(a: [f64; 3], b: [f64; 3]) -> f64 {
    (0..3)
        .map(|i| (a[i] - b[i]) * (a[i] - b[i]))
        .sum::<f64>()
        .sqrt()
}

#[test]
fn the_timeline_flies() {
    let mut k = open_sol(&[]);
    let logs: Vec<J> = read(&format!("{TIMELINE}/logs/index.json"))["logs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| read(&format!("{TIMELINE}/logs/{}", r["path"].as_str().unwrap())))
        .collect();
    assert!(logs.len() > 100);
    let r = send(
        &mut k,
        json!({"op":"hold_flights","source":"fan.for-all-mankind","system":SOL,"logs":logs,"count_from":"present"}),
    );
    assert_eq!(r["held"], logs.len(), "{r}");

    // The race to Mars, with everyone on the way.
    let r = at(&mut k, noon(1994, 12, 1));
    for name in [
        "Phoenix (once Polaris)",
        "Sojourner 1 (Sojourner-T)",
        "Mars-94",
        "North Korean Mars capsule",
    ] {
        assert!(
            r["ships"]
                .as_array()
                .unwrap()
                .iter()
                .any(|s| s["name"] == name),
            "{name} is not under way: {r}"
        );
    }
    // Jamestown is on the Moon from the day it landed, and not the week before.
    let moon = |r: &J| {
        r["gathered"].as_array().unwrap().iter().any(|g| {
            g["with"].as_str().unwrap().ends_with("/body:moon")
                && g["names"]
                    .as_array()
                    .unwrap()
                    .iter()
                    .any(|n| n == "Jamestown")
        })
    };
    assert!(!moon(&at(&mut k, noon(1973, 10, 5))));
    assert!(moon(&at(&mut k, noon(1973, 10, 13))));

    // Goldilocks' path really comes to Mars on the day it is caught.
    let r = at(&mut k, noon(2003, 10, 6));
    let d = far(place(&r, "Goldilocks (2003LC)"), place(&r, "Happy Valley"));
    assert!(d < 0.03, "Goldilocks is {d} AU from Mars the day before");

    // The two straight crossings to Titan end where the chart has Titan (the probe already stands there).
    for (day, name) in [
        (noon(2013, 1, 15) - 7200, "Sojourner 1 (Sojourner-T)"),
        (noon(2013, 1, 5) - 7200, "Kosmos-1"),
    ] {
        let r = at(&mut k, day);
        let d = far(place(&r, name), place(&r, "Helios Titan probe"));
        assert!(d < 0.005, "{name} is {d} AU from Titan as it arrives");
    }

    // No course dives at the Sun, as a coasting arc the long way round would.
    for m in 0..(43 * 6) {
        let r = at(&mut k, noon(1969 + m / 6, 1 + 2 * (m % 6), 15));
        for s in r["ships"].as_array().unwrap() {
            let near = place(&r, s["name"].as_str().unwrap());
            let d = far(near, [0.0; 3]);
            assert!(d > 0.6, "{} is {d} AU from the Sun: {s}", s["name"]);
        }
    }
}

/// The same answer, whether a whole number was written with its point (Rust) or without (JavaScript).
fn same(a: &J, b: &J) -> bool {
    match (a, b) {
        (J::Number(a), J::Number(b)) => a.as_f64() == b.as_f64(),
        (J::Array(a), J::Array(b)) => {
            a.len() == b.len() && a.iter().zip(b).all(|(a, b)| same(a, b))
        }
        (J::Object(a), J::Object(b)) => {
            a.len() == b.len() && a.iter().all(|(k, v)| b.get(k).is_some_and(|w| same(v, w)))
        }
        _ => a == b,
    }
}

/// Goldilocks is the app's own generated asteroid, and the mine on it is what the kernel's sums give its people: the
/// answers `scripts/for-all-mankind/ask-rock.mjs` wrote down are still the kernel's.
#[test]
fn goldilocks_is_what_the_kernel_says() {
    let held = read("scripts/for-all-mankind/rock-asked.json");
    let packs: Vec<J> = held["packs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|p| read(&format!("packs/{}/pack.json", p.as_str().unwrap())))
        .collect();
    let mut k = crate::Kernel::new();
    send(&mut k, json!({"op":"load_stack","packs":packs}));
    send(&mut k, held["universe"].clone());
    let body = send(&mut k, held["asks"]["shape"].clone())["body"].clone();
    assert_eq!(body["round"], false, "{body}");
    for (key, was) in held["shape"].as_object().unwrap() {
        let now = body["figure"].get(key).unwrap_or(&body[key]);
        assert!(
            same(now, was),
            "the lump's {key} is {now}, was {was}: run ask-rock.mjs, then rock.mjs"
        );
    }
    for ask in ["base", "station"] {
        let now = send(&mut k, held["asks"][ask].clone())["sums"].clone();
        assert!(
            same(&now, &held[ask]),
            "{ask} is {now}, was {}: run ask-rock.mjs, then rock.mjs",
            held[ask]
        );
    }
}

/// Every log is drawn as a model that a pack this one requires really has.
#[test]
fn every_craft_has_its_model() {
    let mut have = vec![];
    // The bases' plain vehicles (WC1) are of the parts every campaign opens with.
    for dir in [
        "packs/base-parts",
        "store-packs/spaceflight-parts",
        "store-packs/for-all-mankind-parts",
    ] {
        let other = read(&format!("{dir}/pack.json"))["provides"]["other"].clone();
        for d in other["designs"].as_array().unwrap() {
            have.push(format!("design:{}", d["id"].as_str().unwrap()));
        }
        for a in other["builds"]["assemblies"]
            .as_array()
            .into_iter()
            .flatten()
        {
            let a = read(&format!("{dir}/{}", a.as_str().unwrap()));
            have.push(format!("assembly:{}", a["id"].as_str().unwrap()));
        }
    }
    let drawn = read(&format!("{TIMELINE}/craft-designs.json"));
    for r in read(&format!("{TIMELINE}/logs/index.json"))["logs"]
        .as_array()
        .unwrap()
    {
        let to = drawn["by_jcat"][r["gcat"].as_str().unwrap()]
            .as_str()
            .unwrap();
        assert!(
            have.iter().any(|h| h == to),
            "{} is drawn as {to}, which no pack has",
            r["name"]
        );
    }
}

/// The space centres pack: the kernel holds every pad and hall as it reads them, and Kennedy's pad is on the Earth from
/// the year it was built.
#[test]
fn the_space_centres_stand() {
    const CENTRES: &str = "store-packs/space-centres";
    let mut k = open_sol(&[]);
    let logs: Vec<J> = read(&format!("{CENTRES}/logs/index.json"))["logs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| read(&format!("{CENTRES}/logs/{}", r["path"].as_str().unwrap())))
        .collect();
    assert!(logs.len() > 140);
    let r = send(
        &mut k,
        json!({"op":"hold_flights","source":"sse.space-centres","system":SOL,"logs":logs,"count_from":"present"}),
    );
    assert_eq!(r["held"], logs.len(), "{r}");
    // The chart counts them with the Earth, each from the day it was built: Kennedy's first in 1965.
    let standing = |r: &J| {
        r["gathered"]
            .as_array()
            .unwrap()
            .iter()
            .filter(|g| g["with"].as_str().unwrap().ends_with("/body:earth"))
            .map(|g| g["count"].as_u64().unwrap())
            .sum::<u64>()
    };
    let (early, moon, now) = (
        standing(&at(&mut k, noon(1957, 10, 4))),
        standing(&at(&mut k, noon(1969, 7, 15))),
        standing(&at(&mut k, noon(2026, 12, 1))),
    );
    assert!(early > 0 && early < 10, "{early} in 1957");
    assert!(
        moon > 40 && moon < now && now > 120,
        "{moon} in 1969, {now} in 2026"
    );
}
