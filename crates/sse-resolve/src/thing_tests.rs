//! R0: the one record, the level rows and the harness.

use crate::harness::{closure, order_free, two_ends, End};
use crate::level::{Level, Levels};
use crate::thing::*;
use sse_chronicle::{Chronicle, Publisher, UniverseTime};
use sse_core::cbor::Value;
use sse_core::Address;
use std::collections::BTreeMap;

fn addr(s: &str) -> Address {
    s.parse().unwrap()
}
fn publisher() -> Publisher {
    Publisher::new("test.thing", "r0", "1")
}
fn a_thing() -> Thing {
    let mut t = Thing::stub(addr("u:t/gal:0/sys:7"), "star", 2);
    t.claims.insert("mass".into(), 12);
    t.life = Some(Life {
        born_s: -5,
        ends_s: Some(100),
    });
    t.facts.insert("star.mass_msun".into(), Value::Float(0.8));
    t
}
fn keep(ch: &mut Chronicle, t: &Thing, why: Keep) -> bool {
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    match keep_event(ch, &st, t, why, publisher()).unwrap() {
        Some(e) => {
            ch.append(e).unwrap();
            true
        }
        None => false,
    }
}

#[test]
fn a_thing_survives_its_stored_form() {
    let mut t = a_thing();
    t.kept_by = vec![Keep::Name, Keep::Scan];
    let back = Thing::from_facts(&t.address, &t.to_facts()).unwrap();
    assert_eq!(back, t);
    // Facts without a level are not a Thing.
    assert!(Thing::from_facts(&t.address, &t.facts).is_none());
}

#[test]
fn keeping_writes_once_adds_reasons_and_never_redraws() {
    let mut ch = Chronicle::new();
    let t = a_thing();
    assert!(keep(&mut ch, &t, Keep::Look));
    assert!(
        !keep(&mut ch, &t, Keep::Look),
        "the same reason twice writes nothing"
    );
    // A later keep with different numbers adds its reason only.
    let mut later = t.clone();
    later
        .facts
        .insert("star.mass_msun".into(), Value::Float(9.0));
    assert!(keep(&mut ch, &later, Keep::Name));
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    let k = kept(&st, &t.address).unwrap();
    assert_eq!(k.kept_by, vec![Keep::Look, Keep::Name]);
    assert_eq!(k.facts, t.facts, "the first record stands");
    assert_eq!(kept_of(&st, "star").len(), 1);
    assert!(kept_of(&st, "rock").is_empty());
}

#[test]
fn a_pin_replaces_the_drawn_record_and_release_returns_the_stub() {
    let mut ch = Chronicle::new();
    let t = a_thing();
    keep(&mut ch, &t, Keep::Look);
    let mut pin = t.clone();
    pin.how = How::Pinned;
    pin.facts.insert("star.mass_msun".into(), Value::Float(1.0));
    assert!(keep(&mut ch, &pin, Keep::Pin));
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    let k = kept(&st, &t.address).unwrap();
    assert_eq!(k.how, How::Pinned);
    assert_eq!(k.facts["star.mass_msun"], Value::Float(1.0));
    assert_eq!(k.kept_by, vec![Keep::Look, Keep::Pin]);
    let e = release_event(&ch, &st, &t.address, publisher())
        .unwrap()
        .unwrap();
    ch.append(e).unwrap();
    let st = ch.state_at(UniverseTime::seconds(i64::MAX));
    assert!(kept(&st, &t.address).is_none());
    assert!(release_event(&ch, &st, &t.address, publisher())
        .unwrap()
        .is_none());
}

fn row(extra: &str) -> String {
    format!(
        r#"{{"format":"sse.levels/1","levels":[{{"id":"rock","parent":"ground-cell","child_kind":"feature",
        "key":{{"family":"place32","salt":"ROCK","parts":["face","level","i","j"],"version":1}},
        "stock":{{"type":"none","why":"scenery"}},
        "count":{{"plugin":"ground.rocks"}},"keep_on":["name","visit","scan","edit"],
        "facts":"rock"{extra}}}]}}"#
    )
}

#[test]
fn level_rows_load_and_bad_rows_are_refused() {
    let known = |p: &str| p == "ground.rocks";
    let l = Levels::load(&[&row("")], &known).unwrap();
    let rock = l.get("rock").unwrap();
    assert!(!rock.keeps(Keep::Look), "a look never keeps scenery");
    assert!(rock.keeps(Keep::Scan) && rock.keeps(Keep::Pin));
    // Kinds name the level of a drawn child: its own list, or a table's rows.
    let shared = row(r#","kinds":["rock"],"kinds_from":["stones"]"#);
    let l = Levels::load(&[&shared], &known).unwrap();
    let stones = |t: &str, k: &str| t == "stones" && k == "boulder";
    for (segment, kind, found) in [
        ("feature", "rock", true),
        ("feature", "boulder", true),
        ("feature", "crater", false),
        ("body", "rock", false),
    ] {
        assert_eq!(l.of_kind(segment, kind, &stones).is_some(), found, "{kind}");
    }
    let twin = shared.replace(r#""id":"rock""#, r#""id":"stone""#);
    assert!(Levels::load(&[&shared, &twin], &known).is_err(), "one kind");
    // Each fault on its own is refused.
    for (bad, why) in [
        (row("").replace("ROCK", "RK"), "salt"),
        (
            row("").replace("\"why\":\"scenery\"", "\"why\":\" \""),
            "why",
        ),
        (row("").replace("\"name\",", "\"look\",\"name\","), "look"),
        (row("").replace("\"version\":1", "\"version\":0"), "version"),
        (
            row("").replace("\"facts\":\"rock\"", "\"facts\":\"rock.x\""),
            "prefix",
        ),
    ] {
        assert!(Levels::load(&[&bad], &known).is_err(), "{why}");
    }
    assert!(
        Levels::load(&[&row("")], &|_| false).is_err(),
        "unknown plug-in"
    );
    assert!(
        Levels::load(&[&row(""), &row("")], &known).is_err(),
        "twice"
    );
}

fn level(stock: &str) -> Level {
    let t = row("").replace(r#"{"type":"none","why":"scenery"}"#, stock);
    Levels::load(&[&t], &|_| true).unwrap().rows["rock"].clone()
}
fn child(n: u64) -> Thing {
    let mut t = Thing::stub(addr(&format!("u:t/cell:0/feature:{n}")), "rock", 1);
    t.claims.insert("mass".into(), n);
    t
}

#[test]
fn closure_is_exact_for_budgets_and_bounded_for_expected() {
    let stock: BTreeMap<String, u64> = [("mass".to_string(), 6)].into();
    let exact = level(r#"{"type":"budgets","ids":["mass"]}"#);
    let kids = [child(1), child(2), child(3)];
    assert_eq!(closure(&exact, &stock, &kids).unwrap(), 1.0);
    // One unit short is a fault, absolutely.
    assert!(closure(&exact, &stock, &kids[..2]).is_err());
    let near = level(r#"{"type":"expected","ids":["mass"],"tolerance":0.2,"why":"CC6"}"#);
    let big: BTreeMap<String, u64> = [("mass".to_string(), 100)].into();
    let ninety: Vec<Thing> = (0..9).map(|_| child(10)).collect();
    assert_eq!(closure(&near, &big, &ninety).unwrap(), 0.9);
    let half: Vec<Thing> = (0..5).map(|_| child(10)).collect();
    assert!(closure(&near, &big, &half).is_err());
    // A level with no stock may not claim any.
    let none = level(r#"{"type":"none","why":"scenery"}"#);
    assert!(closure(&none, &stock, &kids).is_err());
    assert_eq!(
        closure(&none, &stock, &[Thing::stub(addr("u:t/x:1"), "rock", 1)]).unwrap(),
        1.0
    );
}

#[test]
fn the_order_test_catches_an_answer_that_leaks_order() {
    let keys: Vec<Address> = (0..4).map(|i| addr(&format!("u:t/x:{i}"))).collect();
    order_free(&keys, |a| Ok(Thing::stub(a.clone(), "rock", 1))).unwrap();
    // A maker whose answer depends on how many it made before goes red.
    let mut n = 0u64;
    let leaky = order_free(&keys, |a| {
        n += 1;
        let mut t = Thing::stub(a.clone(), "rock", 1);
        t.facts.insert("rock.n".into(), Value::Int(n as i128));
        Ok(t)
    });
    assert!(leaky.is_err());
}

#[test]
fn every_flow_has_two_ends() {
    let e = |amount| End {
        flow: "death".into(),
        from: addr("u:t/sys:1"),
        to: addr("u:t/ring:0"),
        amount,
    };
    two_ends(&[e(5)], &[e(5)]).unwrap();
    assert!(two_ends(&[e(5)], &[]).is_err(), "never arrives");
    assert!(two_ends(&[], &[e(5)]).is_err(), "never left");
    assert!(two_ends(&[e(5)], &[e(4)]).is_err(), "amounts differ");
}

fn authored_row(body: &str) -> String {
    format!(
        r#"{{"format":"sse.levels/1","levels":[{{"id":"place","parent":"body","child_kind":"feature",
        "key":{{"family":"authored","version":1}},
        "stock":{{"type":"none","why":"made by hand"}},
        "keep_on":["edit"],"facts":"place","also_facts":["feature"]{body}}}]}}"#
    )
}

#[test]
fn an_authored_level_draws_nothing_and_is_kept_by_its_edit() {
    let none = |_: &str| false;
    let l = Levels::load(&[&authored_row("")], &none).unwrap();
    let place = l.get("place").unwrap();
    assert!(place.keeps(Keep::Edit) && !place.keeps(Keep::Look));
    assert!(place.owns_fact("place.lat") && place.owns_fact("feature.kind"));
    assert!(
        !place.owns_fact("place") && !place.owns_fact("star.mass") && !place.owns_fact("placex.a")
    );
    // Each fault on its own is refused.
    let any = |_: &str| true;
    for (bad, why) in [
        (authored_row(r#","count":{"plugin":"x"}"#), "count"),
        (authored_row(r#","life":{"plugin":"x"}"#), "life"),
        (authored_row(r#","look_keeps":true"#), "look"),
        (
            authored_row("").replace(r#""keep_on":["edit"]"#, r#""keep_on":["name"]"#),
            "edit",
        ),
        (
            authored_row("").replace(
                r#"{"type":"none","why":"made by hand"}"#,
                r#"{"type":"budgets","ids":["mass"]}"#,
            ),
            "stock",
        ),
        (
            authored_row("").replace(r#""version":1"#, r#""salt":"x","version":1"#),
            "salt",
        ),
        (
            authored_row("").replace(r#"["feature"]"#, r#"["place"]"#),
            "also",
        ),
    ] {
        assert!(Levels::load(&[&bad], &any).is_err(), "{why}");
    }
    // A drawn level still needs its count.
    assert!(Levels::load(
        &[&row("").replace(r#""count":{"plugin":"ground.rocks"},"#, "")],
        &any
    )
    .is_err());
}
