//! Ship designs: kept, replaced, withdrawn and dated.

use super::designs::*;
use super::*;

fn addr(s: &str) -> Address {
    s.parse().unwrap()
}
fn t(y: i64) -> UniverseTime {
    UniverseTime::years(y)
}
fn pubr() -> Publisher {
    Publisher::new("gm", "record", "1")
}
fn draft(name: &str) -> DesignDraft {
    DesignDraft {
        root: addr("u:demo"),
        id: "far-trader".into(),
        name: name.into(),
        design: r#"{"format":"sse.ship.design/1","id":"far-trader","name":"Far trader"}"#.into(),
        writer: "gm".into(),
        reason: None,
        source: Some("v3:uggi.json#ship-7".into()),
        withdraw: false,
    }
}

#[test]
fn a_design_is_kept_replaced_and_withdrawn() {
    let mut ch = Chronicle::new();
    let (a, _) = keep_design(&mut ch, &draft("Far trader"), t(10), &pubr()).unwrap();
    assert_eq!(a.to_string(), "u:demo/design:far-trader");
    let now = designs_at(ch.events(), t(20));
    assert_eq!(now.len(), 1);
    assert_eq!(now[0].name, "Far trader");
    assert_eq!(now[0].source.as_deref(), Some("v3:uggi.json#ship-7"));
    keep_design(&mut ch, &draft("Far trader II"), t(30), &pubr()).unwrap();
    assert_eq!(
        design_at(ch.events(), t(20), "far-trader").unwrap().name,
        "Far trader"
    );
    assert_eq!(
        design_at(ch.events(), t(40), "far-trader").unwrap().name,
        "Far trader II"
    );
    assert_eq!(history(ch.events(), t(40)).len(), 2);
    let mut w = draft("");
    w.withdraw = true;
    w.design = String::new();
    keep_design(&mut ch, &w, t(50), &pubr()).unwrap();
    assert!(designs_at(ch.events(), t(60)).is_empty());
    assert!(design_at(ch.events(), t(40), "far-trader").is_some());
}

#[test]
fn a_design_must_be_json_and_belong_to_a_universe() {
    let mut ch = Chronicle::new();
    let mut d = draft("x");
    d.design = "not json".into();
    assert!(keep_design(&mut ch, &d, t(1), &pubr()).is_err());
    let mut d = draft("x");
    d.root = addr("u:demo/sys:tarn");
    assert!(keep_design(&mut ch, &d, t(1), &pubr()).is_err());
}
