//! The books: a galaxy in a cell taking loose matter and a neighbour.

use crate::books::{Account, Amounts, Books, Counter, Transfer};
use crate::harness::{closure, two_ends};
use crate::level::Levels;
use crate::thing::Thing;
use sse_core::Address;

const ROW: &str = r#"{"format":"sse.levels/1","levels":[{"id":"halo","parent":"cell","child_kind":"halo",
  "key":{"family":"keyed64","salt":"t","version":1},
  "stock":{"type":"budgets","ids":["matter","turn.x"],"signed":["turn.x"]},
  "count":{"plugin":"p"},
  "flows":[{"name":"loose","from":"cell","to":"halo","carries":["matter","turn.x"]},
           {"name":"merge","from":"halo","to":"halo","carries":["matter","turn.x"]}],
  "keep_on":["name"],"facts":"halo"}]}"#;

fn levels() -> Levels {
    Levels::load(&[ROW], &|p| p == "p").unwrap()
}
fn at(s: &str) -> Account {
    let (a, e) = s.split_once('#').unwrap_or((s, ""));
    Account::new(&a.parse().unwrap(), e)
}
fn some(matter: i64, turn: i64) -> Amounts {
    [("matter".into(), matter), ("turn.x".into(), turn)].into()
}
fn line(at_s: i64, flow: &str, from: &str, to: &str, amounts: Amounts) -> Transfer {
    Transfer {
        at_s,
        flow: flow.into(),
        from: at(from),
        to: at(to),
        amounts,
    }
}
const CELL: &str = "u:t/cell:0.0.0";
const BIG: &str = "u:t/cell:0.0.0/halo:0";
const SMALL: &str = "u:t/cell:0.0.0/halo:1";

fn story() -> Vec<Transfer> {
    vec![
        line(10, "loose", CELL, BIG, some(60, 7)),
        line(20, "loose", CELL, SMALL, some(20, -9)),
        line(30, "merge", SMALL, BIG, some(20, -9)),
    ]
}
fn written(lines: impl IntoIterator<Item = Transfer>) -> Books {
    let mut b = Books::new();
    b.open(at(CELL), some(100, 0)).unwrap();
    for t in lines {
        b.post(t).unwrap();
    }
    b
}

#[test]
fn what_one_takes_the_other_loses_at_every_date() {
    let b = written(story());
    let cell: Address = CELL.parse().unwrap();
    for t in [0, 10, 15, 20, 30, 99] {
        let all = b.under(&cell, t);
        assert_eq!((all["matter"], all["turn.x"]), (100, 0), "at {t}");
    }
    assert_eq!(b.balance(&at(BIG), "matter", 29), 60);
    assert_eq!(b.balance(&at(BIG), "matter", 30), 80);
    assert_eq!(b.balance(&at(SMALL), "matter", 30), 0);
    // The web round them turns the other way: nothing turns from nothing.
    assert_eq!(b.balance(&at(BIG), "turn.x", 30), -2);
    assert_eq!(b.balance(&at(CELL), "turn.x", 30), 2);
    two_ends(&levels(), &b).unwrap();
}

#[test]
fn the_order_they_were_written_in_never_shows() {
    assert_eq!(written(story()), written(story().into_iter().rev()));
    // The same line twice is two transfers, not one.
    let twice = written([story()[0].clone(), story()[0].clone()]);
    assert_eq!(twice.balance(&at(BIG), "matter", 10), 120);
}

#[test]
fn spending_what_you_do_not_have_is_found_by_its_first_date() {
    // It swallows more than its neighbour ever held.
    let mut s = story();
    s[2] = line(30, "merge", SMALL, BIG, some(50, 0));
    let e = two_ends(&levels(), &written(s)).unwrap_err();
    assert!(
        e.contains("halo:1") && e.contains("30 short of matter at 30"),
        "{e}"
    );
    // What arrives on a date may leave on it.
    let mut s = story();
    s[2].at_s = 20;
    two_ends(&levels(), &written(s)).unwrap();
    // The cell cannot give more than it opened with.
    let b = written([line(5, "loose", CELL, BIG, some(101, 0))]);
    assert_eq!(b.overdrawn(|_| false)[0].short, 1);
}

#[test]
fn a_flow_no_row_names_or_lets_carry_that_is_refused() {
    let b = written([line(5, "gift", CELL, BIG, some(1, 0))]);
    assert!(b.check(&levels()).unwrap_err().contains("gift"));
    let b = written([line(5, "loose", CELL, BIG, [("gold".into(), 1)].into())]);
    assert!(b.check(&levels()).unwrap_err().contains("gold"));
    let mut b = Books::new();
    b.open(at(CELL), some(1, 0)).unwrap();
    assert!(b.open(at(CELL), some(1, 0)).is_err(), "opens once");
    assert!(b.post(line(0, "loose", CELL, CELL, some(1, 0))).is_err());
}

#[test]
fn entries_of_one_thing_keep_their_own_and_sum_to_it() {
    let mut b = written([line(
        1,
        "loose",
        CELL,
        "u:t/cell:0.0.0/halo:0#hot",
        some(9, 4),
    )]);
    b.post(line(
        2,
        "loose",
        "u:t/cell:0.0.0/halo:0#hot",
        "u:t/cell:0.0.0/halo:0#gas",
        some(5, 1),
    ))
    .unwrap();
    assert_eq!(b.balance(&at("u:t/cell:0.0.0/halo:0#hot"), "matter", 2), 4);
    assert_eq!(b.under(&BIG.parse().unwrap(), 2)["matter"], 9);
}

#[test]
fn small_steps_count_to_the_same_units_as_one() {
    let mut c = Counter::new(10.0);
    let n: i64 = (0..1000).map(|_| c.count(1.23)).sum();
    assert_eq!(n, Counter::new(10.0).count(1230.0));
    // Back down again, to nothing.
    assert_eq!(n + c.count(-1230.0), 0);
}

#[test]
fn claims_that_can_point_either_way_close_too() {
    let l = levels();
    let thing = |a: &str, m, t| {
        let mut x = Thing::stub(a.parse().unwrap(), "halo", 1);
        x.claims = some(m, t);
        x
    };
    let two = [thing(BIG, 70, 12), thing(SMALL, 30, -12)];
    assert_eq!(
        two[1],
        Thing::from_facts(&two[1].address, &two[1].to_facts()).unwrap()
    );
    closure(l.get("halo").unwrap(), &some(100, 0), &two).unwrap();
    assert!(closure(l.get("halo").unwrap(), &some(100, 1), &two).is_err());
}
