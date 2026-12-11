//! RO2 through the API (ship roles design 4.4 and 4.5): a ship running the
//! route program flies its own standing orders a few stops at a time when
//! the campaign's now moves, finds its own ship from its construct, and
//! sleeps between; the record is the same however the clock got there.

use crate::Kernel;
use serde_json::{json, Value as J};

fn ask(k: &mut Kernel, v: J) -> J {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

const T0: i64 = 63_115_200_000; // Sol fixture's own epoch.
const D: i64 = 86_400;

fn pack(n: &str) -> J {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    serde_json::from_str(
        &std::fs::read_to_string(root.join(format!("packs/{n}/pack.json"))).unwrap(),
    )
    .unwrap()
}

/// A fleet pack for the toy Sol fixture: the shipped route, flown on the
/// fixture (a campaign flies in the ship's own system), and a patrol ship
/// template that runs it.
fn fleet_pack() -> J {
    json!({
        "format": "sse.pack/2", "id": "test.fleet", "version": "0.1.0", "kind": ["game-system"],
        "kernel_range": "^0.1", "licence": "Apache-2.0",
        "provides": {"other": {
            "templates": {"templates": [
                {"id": "test.patrol", "kind": "ship", "label": "Patrol",
                 "facts": {"construct.nav_ship": "fusion-torch"}, "programs": ["route-sol"]}
            ]},
            "programs": {"programs": [
                {"id": "route-sol", "start": "fly",
                 "states": [{"id": "fly", "act": {"kind": "fly", "payload": {"fixture": "sol"}}}]}
            ]}
        }}
    })
}

fn open() -> Kernel {
    let mut k = Kernel::new();
    let r = ask(
        &mut k,
        json!({"op": "load_stack", "packs": [pack("base-nav"), pack("base-manifest"), pack("base-ship-roles"), fleet_pack()]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = ask(
        &mut k,
        json!({"op": "open_universe", "id": "sol", "seed": "fleet"}),
    );
    assert_eq!(r["type"], "universe_opened", "{r}");
    let seats = json!([{"id": "helm", "label": "Helm", "audience": "helm", "authority": "player",
        "may_send": [], "program": "route-sol"}]);
    let r = ask(
        &mut k,
        json!({"op": "set_seats", "seats": seats, "at_s": 0}),
    );
    assert_eq!(r["type"], "seats_set", "{r}");
    k
}

fn set_kept(k: &mut Kernel, a: &str, kind: &str, value: J) {
    let r = ask(
        k,
        json!({"op": "set_kept", "address": a, "kind": kind, "value": value, "at_s": 0}),
    );
    assert_eq!(r["type"], "kept_set", "{r}");
}

/// A patrol with its orders, running the route from `T0`.
fn patrol(k: &mut Kernel, name: &str, stops: J) -> String {
    let c = ask(
        k,
        json!({"op": "create", "template": "test.patrol", "under": "u:sol", "name": name, "at_s": 0}),
    );
    let a = c["address"]
        .as_str()
        .unwrap_or_else(|| panic!("{c}"))
        .to_string();
    set_kept(k, &a, "orders.stops", stops);
    set_kept(k, &a, "orders.repeat", json!("loop"));
    // Torch patrols: the fastest course, never waiting years for a window.
    set_kept(k, &a, "orders.drive", json!("fastest"));
    set_kept(k, &a, "orders.max_leg", json!(30.0 * 86_400.0));
    let r = ask(
        k,
        json!({"op": "attach_program", "address": a, "program": "route-sol", "seat": "helm", "at_s": T0}),
    );
    assert_eq!(r["type"], "program_attached", "{r}");
    a
}

fn fleet() -> (Kernel, Vec<String>) {
    let mut k = open();
    let a = patrol(
        &mut k,
        "Tachi",
        json!([{"to": "Mars", "hold_days": 3}, {"to": "Earth", "hold_days": 2}]),
    );
    let b = patrol(
        &mut k,
        "Kittur",
        json!([{"to": "Venus", "hold_days": 1}, {"to": "Earth", "hold_days": 4}]),
    );
    (k, vec![a, b])
}

fn now(k: &mut Kernel, at_s: i64) -> J {
    let r = ask(k, json!({"op": "set_campaign_now", "at_s": at_s}));
    assert_eq!(r["type"], "campaign_now_is", "{r}");
    r
}

/// The record's head (no read op answers it, so straight from the universe).
fn record(k: &mut Kernel) -> J {
    J::String(k.universe.as_ref().expect("a universe").record.head().hex())
}

fn kept(k: &mut Kernel, a: &str, kind: &str) -> J {
    let r = ask(k, json!({"op": "record", "address": a}));
    r["kept"]
        .as_array()
        .into_iter()
        .flatten()
        .find(|v| v["kind"] == kind)
        .map_or(J::Null, |v| v["value"].clone())
}

#[test]
fn a_route_flies_its_orders_when_the_clock_moves_and_sleeps_between() {
    let (mut k, ships) = fleet();
    // Attached but the clock has not moved: nothing flown yet.
    assert_eq!(kept(&mut k, &ships[0], "orders.stops_made"), J::Null);
    let r = now(&mut k, T0);
    let ran = r["ran"].as_array().unwrap_or_else(|| panic!("{r}"));
    assert_eq!(ran.len(), 2, "{r}");
    for line in ran {
        assert!(line.get("refused").is_none(), "{line}");
        assert_eq!(
            line["flew"]["stops"].as_array().unwrap().len(),
            2,
            "horizon 2: {line}"
        );
        assert!(line["wake_s"].as_i64().unwrap() > T0, "{line}");
    }
    // Earliest first, ties by address: both due at T0, so by address.
    assert!(ran[0]["address"].as_str() < ran[1]["address"].as_str());
    assert_eq!(kept(&mut k, &ships[0], "orders.stops_made"), json!(2));
    // A loop starts where it ends: the first leg leaves the last stop.
    assert_eq!(ran[0]["flew"]["from"], "Earth", "{}", ran[0]);
    // Moving a second on wakes nobody: the ships sleep until their last stop is held.
    let r = now(&mut k, T0 + 1);
    assert!(r.get("ran").is_none(), "{r}");
    // A year on, each has flown round its loop again and again, in time order.
    let r = now(&mut k, T0 + 365 * D);
    let ran = r["ran"].as_array().unwrap_or_else(|| panic!("{r}"));
    assert!(ran.len() >= 4, "{r}");
    let at: Vec<i64> = ran.iter().map(|l| l["at_s"].as_i64().unwrap()).collect();
    assert!(at.windows(2).all(|w| w[0] <= w[1]), "{at:?}");
    for l in ran {
        assert!(l.get("refused").is_none(), "{l}");
    }
    // Back in time runs nothing.
    let r = now(&mut k, T0 + 10 * D);
    assert!(r.get("ran").is_none(), "{r}");
}

/// The three ways of design 4.4: the clock moved a day at a time with the
/// ships read in between, a fortnight at a time unread, and in one jump all
/// give the same record. Seen red with each tick run at the move's now
/// instead of its own wake second.
#[test]
fn the_record_is_the_same_however_the_clock_gets_there() {
    let end = T0 + 120 * D;
    let run = |step: i64, watch: bool| -> J {
        let (mut k, ships) = fleet();
        let mut t = T0;
        loop {
            now(&mut k, t);
            if watch {
                for s in &ships {
                    let r = ask(
                        &mut k,
                        json!({"op": "flight_now", "construct": s, "at_s": t, "fixture": "sol"}),
                    );
                    assert!(r.get("code").is_none_or(|c| c != "internal"), "{r}");
                }
            }
            if t >= end {
                break;
            }
            t = (t + step).min(end);
        }
        record(&mut k)
    };
    let jump = run(end - T0, false);
    assert_eq!(run(D, true), jump, "a day at a time, watched");
    assert_eq!(run(14 * D, false), jump, "a fortnight at a time");
}

#[test]
fn the_ship_comes_from_the_construct_and_a_bad_order_sleeps_with_its_reason() {
    let mut k = open();
    let a = patrol(&mut k, "Barkeith", json!([{"to": "Mars"}]));
    // No ship given: fly finds it from the construct's nav ship.
    let r = ask(
        &mut k,
        json!({"op": "fly", "construct": a, "from": "Earth", "stops": [{"to": "Mars"}],
            "depart_s": T0, "at_s": 0, "fixture": "sol"}),
    );
    assert_eq!(r["type"], "flown", "{r}");
    // Orders that cannot be flown: refused in the report, and the program sleeps.
    let b = patrol(&mut k, "Nowhere", json!([{"to": "Vulcan"}]));
    let r = now(&mut k, T0);
    let line = r["ran"]
        .as_array()
        .unwrap()
        .iter()
        .find(|l| l["address"] == b.as_str())
        .cloned()
        .unwrap_or_else(|| panic!("{r}"));
    assert!(line["refused"]["message"].is_string(), "{line}");
    assert_eq!(line["wake_s"], J::Null, "{line}");
    let r = now(&mut k, T0 + 400 * D);
    assert!(
        !r["ran"]
            .as_array()
            .into_iter()
            .flatten()
            .any(|l| l["address"] == b.as_str()),
        "{r}"
    );
}

/// The bench row of design 4.4 (a measurement, not a gate; run by hand with
/// `cargo test --release -p sse-kernel --lib wake_tests::bench -- --ignored --nocapture`):
/// 100 and 200 torch patrols flown for a year of campaign time in one move.
#[test]
#[ignore]
#[allow(clippy::disallowed_methods)] // a wall clock to time the run, outside the kernel
fn bench_a_fleet_for_a_year() {
    let days: i64 = std::env::var("SSE_BENCH_DAYS")
        .ok()
        .and_then(|d| d.parse().ok())
        .unwrap_or(365);
    for n in [10usize, 100, 200] {
        let mut k = open();
        let loops = [
            json!([{"to": "Mars", "hold_days": 3}, {"to": "Earth", "hold_days": 2}]),
            json!([{"to": "Venus", "hold_days": 1}, {"to": "Earth", "hold_days": 4}]),
            json!([{"to": "Mars", "hold_days": 2}, {"to": "Venus", "hold_days": 2}]),
        ];
        for i in 0..n {
            patrol(&mut k, &format!("Ship {i}"), loops[i % 3].clone());
        }
        let start = std::time::Instant::now();
        let r = ask(
            &mut k,
            json!({"op": "set_campaign_now", "at_s": T0 + days * D}),
        );
        let took = start.elapsed();
        let ran = r["ran"].as_array().map_or(0, Vec::len);
        let refused = r["ran"]
            .as_array()
            .into_iter()
            .flatten()
            .filter(|l| l.get("refused").is_some())
            .count();
        eprintln!(
            "BENCH {n} ships, {days} days: {ran} ticks ({refused} refused), left {}, {:.2} s, {:.1} ms a tick",
            r["left"],
            took.as_secs_f64(),
            took.as_secs_f64() * 1000.0 / ran.max(1) as f64
        );
    }
}
