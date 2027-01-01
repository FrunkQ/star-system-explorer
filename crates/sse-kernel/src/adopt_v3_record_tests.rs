//! A V3 save's GM content lands as live campaign content on adopt: public
//! text as facts, GM notes in the record, tags declared, and several files
//! into one campaign without a clash or a second copy.

use serde_json::{json, Value};
use sse_chronicle::UniverseTime;

const SOL: &str = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");

fn send(k: &mut crate::Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn opened() -> crate::Kernel {
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        json!({"op": "open_universe", "id": "rec", "seed": "rec"}),
    );
    assert!(r["type"] != "error", "{r}");
    k
}

#[test]
fn gm_notes_go_to_the_record_and_public_text_to_the_facts() {
    let mut k = opened();
    let r = send(&mut k, json!({"op": "adopt", "import_v3": SOL}));
    assert_eq!(r["type"], "adopted", "{r}");
    let rec = &r["record"];
    // The starmap's GM notes, Earth's GM notes and the hand-forced physics tag.
    assert_eq!(rec["notes"], 3, "{rec}");
    assert!(rec["tags_declared"].as_u64().unwrap() >= 1, "{rec}");
    let earth = "u:rec/sys:@sn-sol/body:@earth";
    let n = send(&mut k, json!({"op": "record", "address": earth}));
    let notes = n["notes"].as_array().unwrap_or_else(|| panic!("{n}"));
    let cult = notes
        .iter()
        .find(|x| x["text"] == "the cult hides here")
        .unwrap_or_else(|| panic!("{n}"));
    assert_eq!(cult["audience"], "gm", "{cult}");
    assert!(notes.iter().all(|x| x["audience"] == "gm"), "{n}");
    // What every reader may see is a fact in the chronicle, not a record note.
    let u = k.universe.as_ref().unwrap();
    let st = u.chronicle.state_at(UniverseTime::seconds(i64::MAX));
    let a: sse_core::Address = earth.parse().unwrap();
    assert_eq!(
        st.facts[&a].get("description"),
        Some(&sse_core::cbor::Value::Text("Blue and green.".into()))
    );
}

#[test]
fn the_same_file_twice_is_refused_and_a_second_file_takes_its_own_key() {
    let mut k = opened();
    let r = send(&mut k, json!({"op": "adopt", "import_v3": SOL}));
    assert_eq!(r["type"], "adopted", "{r}");
    let again = send(&mut k, json!({"op": "adopt", "import_v3": SOL}));
    assert_eq!(again["type"], "error", "{again}");
    assert_eq!(again["code"], "already_imported", "{again}");
    // Another file whose system has the same V3 id joins beside it.
    let other = SOL.replacen("Synthetic Sol", "Another Sol", 1);
    let r = send(&mut k, json!({"op": "adopt", "import_v3": other}));
    assert_eq!(r["type"], "adopted", "{r}");
    assert_eq!(r["systems"][0], "u:rec/sys:@sn-sol-2", "{r}");
}

#[test]
fn v3_tag_colours_come_over_as_a_category_and_what_differs_from_it() {
    let mut v: Value = serde_json::from_str(SOL).unwrap();
    v["coiCategories"] = json!([{
        "id": "owner", "label": "Political control", "color": "#FFFFFF", "enabled": true,
        "tags": [{"key": "owner/earth", "label": "Earth", "color": "#26c"},
            {"key": "owner/mars", "label": "Mars"}]
    }]);
    fn tag(v: &mut Value) -> bool {
        match v {
            Value::Object(o) if o.get("name") == Some(&json!("Earth")) => {
                let t = json!([{"key": "owner/earth", "manual": true}, {"key": "owner/mars", "manual": true}]);
                o.insert("tags".into(), t);
                true
            }
            Value::Object(o) => o.values_mut().any(tag),
            Value::Array(a) => a.iter_mut().any(tag),
            _ => false,
        }
    }
    assert!(tag(&mut v), "Earth is in the fixture");
    let mut k = opened();
    let r = send(&mut k, json!({"op": "adopt", "import_v3": v.to_string()}));
    assert_eq!(r["type"], "adopted", "{r}");
    let t = send(&mut k, json!({"op": "tags_in"}))["tags"].clone();
    let find = |list: &str, id: &str| {
        t[list]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["id"] == id)
            .cloned()
            .unwrap_or_else(|| panic!("no {id}: {t}"))
    };
    let g = find("groups", "owner");
    assert_eq!(
        (&g["label"], &g["colour"]),
        (&json!("Political control"), &json!("#ffffff")),
        "{g}"
    );
    assert_eq!(find("tags", "owner.earth")["colour"], "#2266cc");
    // Mars had no colour of its own, so it follows the category.
    assert!(find("tags", "owner.mars").get("colour").is_none());
}
