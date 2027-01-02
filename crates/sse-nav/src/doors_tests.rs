use super::*;
use serde_json::{json, Value as J};

/// What the renderer said of each craft's box behind each door (renderer
/// test `door-sizes.test.ts` writes it and checks it is still so): the two
/// must say the same of all of them.
#[test]
fn the_kernel_and_the_picture_say_the_same_of_every_box_and_door() {
    let all: J = serde_json::from_str(include_str!(
        "../../../packages/renderer/test/door-fits.json"
    ))
    .unwrap();
    let doors: BTreeMap<String, Doorway> = serde_json::from_value(all["doors"].clone()).unwrap();
    let rows = all["fits"].as_array().unwrap();
    let mut seen = [0usize; 3];
    for r in rows {
        let d = &doors[r["door"].as_str().unwrap()];
        let f = fit(d, serde_json::from_value(r["across_m"].clone()).unwrap());
        assert_eq!(json!(f.goes), r["goes"], "{r} {f:?}");
        seen[f.goes as usize] += 1;
        if f.goes == Goes::No {
            continue;
        }
        assert!(
            (f.out_m - r["out_m"].as_f64().unwrap()).abs() < 1e-3,
            "{r} {f:?}"
        );
        for i in 0..2 {
            let w = r["wants_m"][i].as_f64().unwrap();
            assert!((f.wants_m[i] - w).abs() < 1e-3, "{r} {f:?}");
        }
    }
    assert!(seen.iter().all(|n| *n >= 10), "in, part, no: {seen:?}");
}

fn part(v: J) -> BuiltPart {
    serde_json::from_value(v).unwrap()
}

#[test]
fn a_door_stands_as_asked_else_as_its_state_says_else_as_built() {
    let door = part(json!({"key": "a", "part": "bay", "door": {"side": "top"}}));
    let gate = part(json!({"key": "a", "part": "room-garage", "opening": "gate"}));
    let open = |p: &BuiltPart, s: Option<&State>, a: Option<&Asked>, t: f64| stands(p, s, a, t);
    assert!(open(&door, None, None, 0.0).open, "a door is built open");
    assert!(!open(&gate, None, None, 0.0).open, "and a gate shut");
    let ramp = part(
        json!({"key": "a", "part": "bay", "shut": false, "door": {"side": "stern", "falls_deg": 13.3}}),
    );
    assert!(
        !open(&ramp, None, None, 0.0).open,
        "a ramp past level is built shut"
    );
    let shut: State = serde_json::from_value(json!({"id": "x", "poses": {"a": "shut"}})).unwrap();
    assert!(!open(&door, Some(&shut), None, 0.0).open);
    let asked = Asked {
        s: 60.0,
        hand: Some(Hand {
            open: true,
            since_s: 100.0,
            within: Some("x".into()),
        }),
        ..Asked::default()
    };
    let on_the_way = open(&door, Some(&shut), Some(&asked), 130.0);
    assert!(!on_the_way.open);
    assert_eq!(
        on_the_way.moving,
        Some(Moving {
            to_open: true,
            there_s: 160.0
        })
    );
    assert!(open(&door, Some(&shut), Some(&asked), 160.0).open);
    let other: State = serde_json::from_value(json!({"id": "y", "poses": {"a": "shut"}})).unwrap();
    let put = open(&door, Some(&other), Some(&asked), 160.0);
    assert!(!put.open, "put in another state since, that one says");
}

#[test]
fn a_door_takes_as_long_as_its_own_change_of_state_else_a_minute() {
    let states: Vec<State> = serde_json::from_value(json!([
        {"id": "o", "poses": {"a": "open", "b": "open"}, "to": [{"state": "s", "s": 25}]},
        {"id": "s", "poses": {"a": "shut", "b": "open"}, "to": [{"state": "o", "s": 40}]}
    ]))
    .unwrap();
    assert_eq!(takes_s("a", &states), 25.0);
    assert_eq!(takes_s("b", &states), DOOR_S);
    assert_eq!(takes_s("a", &[]), DOOR_S);
}

#[test]
fn sizes_that_are_no_sizes_are_refused() {
    for bad in [
        json!({"across_m": {"": [1.0, 0.0, 2.0]}}),
        json!({"across_m": {"": [1.0, -3.0, 2.0]}}),
        json!({"across_m": {}, "doors": {"a": {"open_m": [0, 1, 0, 1], "face_m": 1e99, "walls": []}}}),
    ] {
        let s: Sizes = serde_json::from_value(bad.clone()).unwrap();
        assert!(s.check().is_err(), "{bad}");
    }
}

/// The screens' own reading of the same fact is held to the same file
/// (renderer test `door-sizes.test.ts`).
#[test]
fn a_door_stands_as_the_screens_draw_it_for_everyone_it_opened_for() {
    let all: J = serde_json::from_str(include_str!(
        "../../../packages/renderer/test/door-stands.json"
    ))
    .unwrap();
    let gate = part(json!({"key": "a", "part": "room-garage", "opening": "gate"}));
    let x: State = serde_json::from_value(json!({"id": "x"})).unwrap();
    for c in all["cases"].as_array().unwrap() {
        let asked: Asked = serde_json::from_value(c["asked"].clone()).unwrap();
        for r in c["at"].as_array().unwrap() {
            let s = stands(&gate, Some(&x), Some(&asked), r[0].as_f64().unwrap());
            let moving = r[2] == true;
            let goes_to = s.moving.map_or(s.open, |m| m.to_open);
            assert_eq!(goes_to, r[1] == true, "{} {r}: {s:?}", c["say"]);
            assert_eq!(s.moving.is_some(), moving, "{} {r}: {s:?}", c["say"]);
            if let Some(m) = s.moving {
                assert_eq!(Some(m.there_s), r[3].as_f64(), "{} {r}", c["say"]);
            }
        }
    }
}
