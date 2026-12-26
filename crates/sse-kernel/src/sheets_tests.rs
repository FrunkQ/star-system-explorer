//! `enter_sheet`: a catalogue's rows at their own ids, in one event, and
//! brought up to date without touching what the table changed.

use crate::sol_tests::{open_sol, send, SOL};
use serde_json::{json, Value as J};

fn enter(k: &mut crate::Kernel, sheet: &J, apply: bool) -> J {
    let r = send(
        k,
        json!({"op":"enter_sheet","system":SOL,"title":"Solar System",
            "pack":"sse.base-sol","id":"sol","sheet":sheet,"apply":apply}),
    );
    assert_eq!(r["type"], "sheet_entered", "{r}");
    r
}

fn facts(k: &mut crate::Kernel) -> J {
    send(k, json!({"op":"resolved_system","system":SOL}))["facts"].clone()
}

#[test]
fn a_sheet_enters_in_one_event_at_its_own_ids_with_every_citation() {
    let mut k = open_sol(&[]);
    let r = enter(&mut k, crate::sheets::sol(), true);
    assert_eq!(r["written"], 0, "entered already: {r}");
    assert!(r["event_id"].is_null());
    let a = &r["addresses"];
    assert_eq!(a["earth"], format!("{SOL}/body:earth"));
    assert_eq!(a["moon"], format!("{SOL}/body:earth/body:moon"));
    assert_eq!(a["oort-cloud"], format!("{SOL}/belt:oort-cloud"));
    let x = send(&mut k, json!({"op":"export_chronicle"}));
    let n = x["export"]["events"].as_array().map(Vec::len);
    assert_eq!(n, Some(1), "one event for the whole system");

    let e = send(&mut k, json!({"op":"resolved_system","system":SOL}))["evidence"].clone();
    let sheet = crate::sheets::sol();
    let mut checked = 0;
    for b in sheet["bodies"].as_array().unwrap() {
        let at = a[b["id"].as_str().unwrap()].as_str().unwrap();
        for (f, v) in b["values"].as_object().unwrap() {
            if f == "system.age_gyr" {
                continue;
            }
            let src = sheet["sources"]
                .as_array()
                .unwrap()
                .iter()
                .find(|s| s["id"] == v["src"])
                .unwrap();
            let said = e[at][f]["source"].as_str().unwrap_or_default();
            assert!(
                said.starts_with(src["text"].as_str().unwrap()),
                "{at} {f}: {said}"
            );
            assert_eq!(e[at][f]["evidence"], "catalogued");
            checked += 1;
        }
    }
    assert!(checked > 400, "{checked} values");
}

#[test]
fn a_newer_sheet_brings_what_changed_and_leaves_the_tables_own() {
    let mut k = open_sol(&[]);
    let mars = format!("{SOL}/body:mars");
    let r = send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":0,"edits":[{"address":mars,"field":"body.mass","value":7.0e23}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let before = facts(&mut k);

    // Tomorrow's sheet: a world found first in the list, Mars and Venus
    // measured again, one value withdrawn.
    let mut sheet = crate::sheets::sol().clone();
    let venus = sheet["bodies"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|b| b["id"] == "venus")
        .unwrap();
    venus["values"]["body.mass"]["v"] = json!(4.9e24);
    venus["values"]
        .as_object_mut()
        .unwrap()
        .remove("body.albedo");
    let gone = facts_lost(&before, "venus", &sheet);
    let mars_row = sheet["bodies"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|b| b["id"] == "mars")
        .unwrap();
    mars_row["values"]["body.mass"]["v"] = json!(6.5e23);
    sheet["bodies"].as_array_mut().unwrap().insert(
        1,
        json!({"id":"vulcan","name":"Vulcan","kind":"planet","host":"sun","values":{
            "body.mass":{"v":1.0e22,"unit":"kg","src":"x"}}}),
    );

    let look = enter(&mut k, &sheet, false);
    assert_eq!(facts(&mut k), before, "a look writes nothing");
    let r = enter(&mut k, &sheet, true);
    for n in ["written", "removed", "left"] {
        assert_eq!(r[n], look[n], "{n}: {r}");
    }
    // Venus's mass, and Vulcan's name, kind, host and mass.
    assert_eq!((&r["written"], &r["left"]), (&json!(5), &json!(1)), "{r}");
    assert_eq!(r["removed"], gone, "{r}");
    let after = facts(&mut k);
    assert_eq!(after[&mars]["body.mass"], 7.0e23, "the table's own stays");
    assert_eq!(after[format!("{SOL}/body:venus")]["body.mass"], 4.9e24);
    assert_eq!(after[format!("{SOL}/body:vulcan")]["name"], "Vulcan");
    let earth = format!("{SOL}/body:earth");
    assert_eq!(after[&earth]["name"], "Earth", "no address moved");
    assert_eq!(enter(&mut k, &sheet, true)["written"], 0);
}

/// How many of a body's values the sheet no longer has.
fn facts_lost(before: &J, id: &str, sheet: &J) -> usize {
    let row = sheet["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["id"] == id)
        .unwrap();
    crate::sheets::sol()["bodies"]
        .as_array()
        .unwrap()
        .iter()
        .find(|b| b["id"] == id)
        .unwrap()["values"]
        .as_object()
        .unwrap()
        .keys()
        .filter(|f| row["values"].get(*f).is_none())
        .filter(|f| before[format!("{SOL}/body:{id}")].get(*f).is_some())
        .count()
}

#[test]
fn a_sheet_that_cannot_be_held_is_refused_whole() {
    let mut k = open_sol(&[]);
    let before = facts(&mut k);
    let body = |values: J, host: J| json!({"bodies":[{"id":"a","name":"A","kind":"star","host":host,"values":values}]});
    for (sheet, why) in [
        (
            body(json!({"body.mass":{"v":1.0,"unit":"stone"}}), J::Null),
            "stone",
        ),
        (body(json!({}), json!("nobody")), "no host"),
        (json!({}), "no bodies"),
    ] {
        let r = send(
            &mut k,
            json!({"op":"enter_sheet","system":SOL,"title":"x","pack":"p","id":"i",
                "sheet":sheet,"apply":true}),
        );
        assert_eq!(r["code"], "bad_sheet", "{r}");
        assert!(r["message"].as_str().unwrap().contains(why), "{r}");
    }
    assert_eq!(facts(&mut k), before);

    // A system the table built itself is never laid over with a sheet's rows.
    let own = "u:home/sys:@ours";
    let r = send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":0,
            "edits":[{"address":format!("{own}/star:0"),"field":"body.mass","value":2.0e30}]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let r = send(
        &mut k,
        json!({"op":"enter_sheet","system":own,"title":"x","pack":"sse.base-sol","id":"sol"}),
    );
    assert_eq!(r["code"], "not_from_a_sheet", "{r}");
}
