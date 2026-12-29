//! The Starship to Mars timeline pack: every flight log is held, the fleet is where its courses put it, no depot is
//! emptied before it is filled, and the landings and burns the logs state are ones the kernel itself flies.

use crate::sol_tests::{open_sol, root, send, SOL};
use serde_json::{json, Value as J};

const TIMELINE: &str = "store-packs/starship-to-mars";
const AU: f64 = 1.495_978_707e11;

fn read(rel: &str) -> J {
    serde_json::from_str(&std::fs::read_to_string(root().join(rel)).unwrap()).unwrap()
}

fn logs() -> Vec<J> {
    read(&format!("{TIMELINE}/logs/index.json"))["logs"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| read(&format!("{TIMELINE}/logs/{}", r["path"].as_str().unwrap())))
        .collect()
}

/// A log's events of one kind.
fn events<'a>(log: &'a J, kind: &'a str) -> impl Iterator<Item = &'a J> {
    log["events"]
        .as_array()
        .unwrap()
        .iter()
        .filter(move |e| e["kind"] == kind)
}

type V3 = [f64; 3];

fn len(a: V3) -> f64 {
    a.iter().map(|x| x * x).sum::<f64>().sqrt()
}

fn less(a: V3, b: V3) -> V3 {
    std::array::from_fn(|i| a[i] - b[i])
}

/// Where a ship under way or a world with something standing on it is, metres from the Sun.
fn place(k: &mut crate::Kernel, name: &J, at: i64) -> V3 {
    let r = send(
        k,
        json!({"op":"ships_at","at_s":crate::clock::present_s() + at,"system":SOL}),
    );
    let v = r["ships"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["name"] == *name)
        .or_else(|| {
            let g = r["gathered"].as_array().unwrap();
            g.iter().find(|g| {
                g["with"]
                    .as_str()
                    .unwrap()
                    .ends_with(name.as_str().unwrap())
            })
        })
        .unwrap_or_else(|| panic!("no {name}: {r}"));
    std::array::from_fn(|i| v["r_m"][i].as_f64().unwrap())
}

/// How fast a ship goes past a world, km/s, from the hour that begins at `at`.
fn passing(k: &mut crate::Kernel, ship: &J, world: &str, at: i64) -> f64 {
    let gap = |k: &mut crate::Kernel, t| less(place(k, ship, t), place(k, &json!(world), t));
    len(less(gap(k, at + 3600), gap(k, at))) / 3600.0 / 1000.0
}

/// Every log held over the real Solar System, with a mark standing on each world to measure from.
fn flown(logs: &[J]) -> crate::Kernel {
    let mut k = open_sol(&[]);
    let mut all = logs.to_vec();
    for w in ["earth", "mars"] {
        all.push(json!({"construct": format!("mark-{w}"), "name": format!("Mark on {w}"), "events": [],
            "pieces": [{"from_s": 0, "mark": "estimated", "state": {"kind": "landed", "body": format!("u:sol/sys:sun/body:{w}"), "lat_deg": 0.0, "lon_deg": 0.0}}]}));
    }
    let r = send(
        &mut k,
        json!({"op":"hold_flights","source":"fan.starship-to-mars","system":SOL,"logs":all,"count_from":"present"}),
    );
    assert_eq!(r["held"], all.len(), "{r}");
    k
}

/// The craft pack's design a log is drawn as.
fn craft_of(log: &J) -> String {
    let drawn = read(&format!("{TIMELINE}/craft-designs.json"));
    drawn["by_jcat"][log["gcat"].as_str().unwrap()]
        .as_str()
        .unwrap()
        .trim_start_matches("design:")
        .to_owned()
}

/// The craft pack's lander for a log, as the timeline draws it.
fn lander_of(log: &J) -> J {
    let id = craft_of(log);
    read("store-packs/starship-to-mars-craft/pack.json")["provides"]["other"]["designs"]
        .as_array()
        .unwrap()
        .iter()
        .find(|d| d["id"] == *id)
        .unwrap()["lander"]
        .clone()
}

const DAY: i64 = 86_400;

/// Every crossing is a course the kernel solves; the push each log says it left with is enough for it; and each way of
/// arriving is a landing the kernel flies on no more propellant than the log burns.
#[test]
fn the_fleet_flies() {
    let logs = logs();
    let mut k = flown(&logs);
    let (mut crossings, mut landings) = (0, vec![]);
    for log in &logs {
        for p in log["pieces"].as_array().unwrap() {
            let c = &p["state"]["course"];
            if c["kind"] != "lambert" {
                continue;
            }
            crossings += 1;
            let name = &log["name"];
            let (from, to) = (p["from_s"].as_i64().unwrap(), p["to_s"].as_i64().unwrap());
            let d = len(place(&mut k, name, (from + to) / 2)) / AU;
            assert!((0.95..1.7).contains(&d), "{name} is {d} AU from the Sun");
            let out = c["to"].as_str().unwrap().ends_with("mars");
            let (home, away) = if out {
                ("/body:earth", "/body:mars")
            } else {
                ("/body:mars", "/body:earth")
            };
            // Out of a 300 km orbit, or off the ground of Mars and past its pull.
            let v = passing(&mut k, name, home, from + 5 * DAY);
            let burn = events(log, "burn")
                .filter(|e| (e["at_s"].as_i64().unwrap() - from).abs() < DAY)
                .map(|e| e["dv_m_s"].as_f64().unwrap() / 1000.0)
                .sum::<f64>();
            let least = if out {
                (v * v + 2.0 * 398_600.44 / 6678.0).sqrt() - (398_600.44_f64 / 6678.0).sqrt()
            } else {
                (v * v + 2.0 * 42_828.0 / 3389.5).sqrt()
            };
            assert!(
                burn > least - 0.03 && burn < least + 0.9,
                "{name} leaves at {v:.2} km/s, which takes {least:.2} km/s, not {burn:.2}"
            );
            let v = passing(&mut k, name, away, to - 5 * DAY);
            if !out {
                continue;
            }
            let entry = (v * v + 2.0 * 42_828.0 / 3514.0).sqrt();
            let land = events(log, "landing").next().unwrap()["at_s"]
                .as_i64()
                .unwrap();
            let burn = events(log, "burn")
                .find(|e| (e["at_s"].as_i64().unwrap() - land).abs() < 600)
                .unwrap();
            let lander = lander_of(log);
            landings.push((
                entry,
                lander,
                burn["propellant_t"].as_f64().unwrap(),
                name.clone(),
            ));
        }
    }
    assert_eq!(crossings, 49, "47 out and 2 home");
    // The slowest and the fastest arrival of each kind of ship.
    landings.sort_by(|a, b| {
        (a.1.to_string(), a.0)
            .partial_cmp(&(b.1.to_string(), b.0))
            .unwrap()
    });
    let n = landings.len();
    let ends = (0..n).filter(|&i| {
        i == 0
            || i == n - 1
            || landings[i - 1].1 != landings[i].1
            || landings[i + 1].1 != landings[i].1
    });
    let (mut flown, mut wrong) = (0, vec![]);
    for i in ends {
        let (entry, lander, burn, name) = &landings[i];
        let r = send(
            &mut k,
            json!({"op":"plan_descent","fixture":"Mars","lander":lander,"lat_deg":39.2,"lon_deg":-162.5,"quick":true,
                "entry":{"altitude_m":125_000.0,"speed_m_s":entry * 1000.0,"flight_path_deg":-12.0}}),
        );
        let o = &r["descent"]["descent"]["outcome"];
        println!("{name} meets the air at {entry:.2} km/s: {o}");
        assert_eq!(o["result"], "landed", "{name} at {entry:.2} km/s: {o}");
        let used = o["propellant_used_kg"].as_f64().unwrap() / 1000.0;
        if (used - burn).abs() > 5.0 {
            wrong.push(format!("{name} lands on {used:.1} t, not {burn} t"));
        }
        flown += 1;
    }
    assert!(wrong.is_empty(), "{wrong:#?}");
    assert!(flown >= 4, "{flown}");
}

/// What each log says of cargo and propellant adds up: no depot gives what it was not given, and no ship burns more than
/// it took on.
#[test]
fn the_books_balance() {
    let logs = logs();
    let sum = |log: &J, kind: &str, what: &str| -> f64 {
        events(log, "stop")
            .filter(|e| e["type"] == kind)
            .filter_map(|e| e[what].as_f64())
            .sum()
    };
    let (mut lifted, mut landed, mut boiled) = (0.0, 0.0, 0.0);
    for log in &logs {
        let id = log["construct"].as_str().unwrap();
        if id.starts_with("stm-depot") {
            let tank = if craft_of(log).ends_with("-v4") {
                2300.0
            } else {
                1600.0
            };
            let mut held = 0.0;
            for e in events(log, "stop") {
                let t = e["tonnes"].as_f64().unwrap();
                held += if e["type"] == "load" { t } else { -t };
                assert!((0.0..=tank).contains(&held), "{id} holds {held} t");
            }
            lifted += sum(log, "load", "tonnes");
            boiled += sum(log, "vent", "tonnes");
            assert!(
                events(log, "stop").all(|e| e["journey_id"].is_string()),
                "{id} says which step of the plan each fill serves"
            );
        } else if id.contains("-ship-") {
            let took = sum(log, "refuel", "fuel_kg") / 1000.0;
            let burned: f64 = events(log, "burn")
                .map(|e| e["propellant_t"].as_f64().unwrap())
                .sum();
            assert!(burned <= took, "{id} burns {burned} t of {took} t");
            landed += events(log, "stop")
                .filter(|e| e["type"] == "unload" && e["resource_key"] == "cargo")
                .filter_map(|e| e["tonnes"].as_f64())
                .sum::<f64>();
        }
    }
    println!("{lifted} t of propellant lifted, {landed} t landed on Mars, {boiled} t boiled away");
    assert!(landed > 4000.0 && lifted > 5.0 * landed);
    assert!(boiled > 0.02 * lifted && boiled < 0.1 * lifted);
}

/// Each step's figures, worked out again (`fleet_plan`), give the flights the pack has: the same launches, tankers and
/// stores, and the same fuel to a tonne or two.
#[test]
fn the_figures_give_the_flights_back() {
    let rows = read(&format!("{TIMELINE}/catalogue.json"))["launches"]
        .as_array()
        .unwrap()
        .clone();
    let scenarios =
        read(&format!("{TIMELINE}/pack.json"))["provides"]["other"]["scenarios"].clone();
    let logs = logs();
    let mut k = crate::Kernel::new();
    let (mut steps, mut launches) = (0, 0);
    // The second scenario holds every step of the first.
    let s = &scenarios[1];
    let all = s["steps"].as_array().unwrap().iter();
    for step in all.chain(s["home"].as_array().unwrap()) {
        let (id, plan) = (&step["id"], &step["plan"]);
        let fleets: Vec<&J> = plan["fleets"]
            .as_array()
            .unwrap()
            .iter()
            .map(|f| &f["ship"])
            .collect();
        let r = send(
            &mut k,
            json!({"op":"fleet_plan","fleets":fleets,"stores":plan["stores"]}),
        );
        let p = &r["plan"];
        let n = |what: &str| {
            rows.iter()
                .filter(|r| r[9] == *id && (what.is_empty() || r[8] == what))
                .count() as u64
        };
        let poured: f64 = logs
            .iter()
            .filter(|l| !l["construct"].as_str().unwrap().starts_with("stm-depot"))
            .flat_map(|l| events(l, "stop"))
            .filter(|e| {
                e["type"] == "refuel"
                    && e["journey_id"] == *id
                    && e["from_construct_id"].is_string()
            })
            .map(|e| e["fuel_kg"].as_f64().unwrap() / 1000.0)
            .sum();
        assert_eq!(p["tankers"], n("tanker"), "{id}: {p}");
        assert_eq!(p["stores"], n("store"), "{id}: {p}");
        assert!(
            (p["poured_t"].as_f64().unwrap() - poured).abs() < 2.0,
            "{id}: {p} against {poured}"
        );
        if plan["stores"].is_object() {
            let went = p["ship_launches"].as_u64().unwrap();
            assert_eq!(went + n("tanker") + n("store"), n(""), "{id}: {p}");
            launches += n("");
        }
        steps += 1;
    }
    assert_eq!((steps, launches), (6, 334));
}
