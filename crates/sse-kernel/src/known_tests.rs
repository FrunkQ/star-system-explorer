//! SV1 checks (secrets and visibility design 11): a hidden thing and a
//! kept-back field are absent from every byte sent to a seat; a scoped
//! reveal is one undo; counts never include hidden things; news dated later
//! waits on the campaign clock.

pub(crate) fn send(k: &mut crate::Kernel, v: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

pub(crate) const SYS: &str = "u:kestrel/sys:0";
pub(crate) const TARN: &str = "u:kestrel/sys:0/body:3";
const BASE: &str = "u:kestrel/sys:0/body:3/body:0";
const T: &str = "everyone";

pub(crate) fn kernel() -> crate::Kernel {
    let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let packs = crate::contract::load_packs(&root.join("tests/fixtures/packs"));
    let mut k = crate::Kernel::new();
    let r = send(
        &mut k,
        serde_json::json!({"op":"load_stack","packs":[packs["tarn-observe"]]}),
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        serde_json::json!({"op":"open_universe","id":"kestrel","seed":"k"}),
    );
    let r = send(
        &mut k,
        serde_json::json!({"op":"set_authored_batch","occurred_at_s":0,"edits":[
            {"address": TARN, "field": "name", "value": "Tarn"},
            {"address": TARN, "field": "settlements.population", "value": 31337},
            {"address": BASE, "field": "name", "value": "Tarn Deep"},
            {"address": BASE, "field": "misc.kind", "value": "base"}
        ]}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    k
}

pub(crate) fn set(k: &mut crate::Kernel, v: serde_json::Value) -> serde_json::Value {
    let mut q = serde_json::json!({"op": "set_known", "audience": T, "at_s": 0});
    for (key, x) in v.as_object().unwrap() {
        q[key] = x.clone();
    }
    let r = send(k, q);
    assert_eq!(r["type"], "known_set", "{r}");
    r
}

fn known(k: &mut crate::Kernel, a: &str, field: Option<&str>, at: i64) -> serde_json::Value {
    let mut q = serde_json::json!({"op": "known_to", "address": a, "at_s": at});
    if let Some(f) = field {
        q["field"] = f.into();
    }
    let r = send(k, q);
    assert_eq!(r["type"], "known_to", "{r}");
    r["value"]["audiences"][0].clone()
}

/// Everything one seat of the table could be sent.
fn wire(k: &mut crate::Kernel, at: i64) -> String {
    let mut out = String::new();
    for q in [
        serde_json::json!({"op":"scene","audience":T,"scope":"u:kestrel","at_s":at}),
        serde_json::json!({"op":"disclosures","audience":T,"at_s":at}),
        serde_json::json!({"op":"read_names","address":BASE,"audience":T,"at_s":at}),
        serde_json::json!({"op":"read_names","address":TARN,"audience":T,"at_s":at}),
    ] {
        out.push_str(&send(k, q).to_string());
    }
    out
}

#[test]
fn hidden_things_and_kept_back_fields_never_reach_a_seat() {
    let mut k = kernel();
    set(
        &mut k,
        serde_json::json!({"address": TARN, "landmark": "known"}),
    );
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "gm_only"}),
    );
    set(
        &mut k,
        serde_json::json!({"address": TARN, "field": "settlements.population", "landmark": "gm_only"}),
    );
    let t = known(&mut k, TARN, None, 0);
    assert_eq!(t["landmark"], "known", "{t}");
    assert_eq!(t["rung"], "survey");
    assert_eq!(t["top"], true);
    assert_eq!(t["label"], "The table");
    assert_eq!(
        t["exceptions"],
        serde_json::json!([{"field": "settlements.population", "landmark": "gm_only"}])
    );
    assert_eq!(
        t["withheld"],
        serde_json::json!(["settlements.population"]),
        "{t}"
    );
    let p = known(&mut k, TARN, Some("settlements.population"), 0);
    assert_eq!(p["landmark"], "gm_only");
    let n = known(&mut k, TARN, Some("name"), 0);
    assert_eq!(n["landmark"], "known");
    let b = known(&mut k, BASE, None, 0);
    assert_eq!(b["landmark"], "gm_only", "{b}");
    assert_eq!(b["rung_label"], "GM only");
    // Not one byte of either secret goes to the table.
    let w = wire(&mut k, 0);
    assert!(w.contains("Tarn"), "Tarn itself is known");
    assert!(!w.contains("Tarn Deep"), "{w}");
    assert!(
        !w.contains("31337") && !w.contains("settlements.population"),
        "{w}"
    );
    // The GM still sees both.
    let gm = send(
        &mut k,
        serde_json::json!({"op":"scene","audience":"gm","scope":"u:kestrel","at_s":0}),
    )
    .to_string();
    assert!(gm.contains("Tarn Deep") && gm.contains("31337"));
    // Heard of on a field: the line is there, its value is not.
    set(
        &mut k,
        serde_json::json!({"address": TARN, "field": "settlements.population", "landmark": "heard_of"}),
    );
    let w = wire(&mut k, 0);
    assert!(
        w.contains("settlements.population") && !w.contains("31337"),
        "{w}"
    );
    // A null landmark drops the exception: the field follows Tarn again.
    set(
        &mut k,
        serde_json::json!({"address": TARN, "field": "settlements.population", "landmark": null}),
    );
    assert!(wire(&mut k, 0).contains("31337"));
    assert_eq!(
        known(&mut k, TARN, None, 0)["exceptions"],
        serde_json::json!([])
    );
}

#[test]
fn a_scoped_reveal_is_one_undo_and_counts_never_include_hidden_things() {
    let mut k = kernel();
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "gm_only"}),
    );
    let c = send(
        &mut k,
        serde_json::json!({"op":"known_in","bounds":SYS,"at_s":0}),
    );
    assert_eq!(c["type"], "known_counted", "{c}");
    let row = &c["audiences"][0];
    let seen = send(
        &mut k,
        serde_json::json!({"op":"scene","audience":T,"scope":SYS,"at_s":0}),
    )["scene"]["subjects"]
        .as_array()
        .unwrap()
        .len() as u64;
    assert_eq!(row["gm_only"], 1, "{c}");
    assert_eq!(
        row["known"].as_u64().unwrap() + row["heard_of"].as_u64().unwrap(),
        seen,
        "{c}"
    );
    // The system and everything in it, in one event.
    let r = set(
        &mut k,
        serde_json::json!({"address": SYS, "landmark": "known", "scope": "children"}),
    );
    assert_eq!(r["changed"], 2, "{r}");
    assert_eq!(known(&mut k, BASE, None, 0)["landmark"], "known");
    assert!(wire(&mut k, 0).contains("Tarn Deep"));
    // One undo puts both back.
    let u = send(
        &mut k,
        serde_json::json!({"op":"undo_known","undo":r["undo"],"at_s":0}),
    );
    assert_eq!(u["type"], "known_set", "{u}");
    assert_eq!(known(&mut k, BASE, None, 0)["landmark"], "gm_only");
    assert_eq!(known(&mut k, TARN, None, 0)["landmark"], "heard_of");
    assert!(!wire(&mut k, 0).contains("Tarn Deep"));
    // The same landmark again changes nothing and writes nothing.
    let r = set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "gm_only"}),
    );
    assert_eq!(r["changed"], 0);
    assert!(r.get("undo").is_none());
    // A list.
    let r = set(
        &mut k,
        serde_json::json!({"address": TARN, "landmark": "known", "scope": {"list": [BASE]}}),
    );
    assert_eq!(r["changed"], 2, "{r}");
    // Bad asks are refused.
    for (q, code) in [
        (
            serde_json::json!({"address": TARN, "landmark": "seen"}),
            "bad_landmark",
        ),
        (
            serde_json::json!({"address": TARN, "landmark": "known", "scope": "near"}),
            "bad_scope",
        ),
        (
            serde_json::json!({"address": "u:other/sys:0", "landmark": "known"}),
            "bad_address",
        ),
        (
            serde_json::json!({"address": TARN, "landmark": "known", "audience": "gm"}),
            "bad_audience",
        ),
        (
            serde_json::json!({"address": TARN, "landmark": "known", "field": "observe.view"}),
            "bad_field",
        ),
    ] {
        let mut full = serde_json::json!({"op": "set_known", "audience": T, "at_s": 0});
        for (key, x) in q.as_object().unwrap() {
            full[key] = x.clone();
        }
        assert_eq!(send(&mut k, full)["code"], code);
    }
}

#[test]
fn news_dated_later_waits_and_an_undo_before_it_means_it_never_arrives() {
    let mut k = kernel();
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "gm_only"}),
    );
    let r = set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "heard_of", "from_s": 1000}),
    );
    let b = known(&mut k, BASE, None, 0);
    assert_eq!(b["landmark"], "gm_only");
    assert_eq!(b["from_s"], 1000, "{b}");
    assert!(!wire(&mut k, 999).contains("Tarn Deep"));
    assert_eq!(known(&mut k, BASE, None, 1000)["landmark"], "heard_of");
    assert!(wire(&mut k, 1000).contains("Tarn Deep"));
    // Undone at 10, before it arrives: it never does.
    send(
        &mut k,
        serde_json::json!({"op":"undo_known","undo":r["undo"],"at_s":10}),
    );
    assert_eq!(known(&mut k, BASE, None, 2000)["landmark"], "gm_only");
    assert!(!wire(&mut k, 2000).contains("Tarn Deep"));
}

/// The chart room's shared fixture (SV2): every key it reads is in the
/// kernel's answer, and every request it sends is taken. Its Kestrel is the
/// test drive's (system 1); here Tarn is system 0's.
#[test]
fn the_shared_fixture_is_what_the_kernel_answers_and_takes() {
    let root = std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..");
    let fx: serde_json::Value = serde_json::from_str(
        &std::fs::read_to_string(root.join("tests/fixtures/sv/known-to.json")).unwrap(),
    )
    .unwrap();
    let here = |v: &serde_json::Value| -> serde_json::Value {
        serde_json::from_str(&v.to_string().replace("u:kestrel/sys:1", SYS)).unwrap()
    };
    let mut k = kernel();
    for a in fx["answers"].as_array().unwrap() {
        let r = send(&mut k, here(&a["ask"]));
        assert_eq!(r["type"], "known_to", "{r}");
        let want = &a["value"]["audiences"][0];
        let got = &r["value"]["audiences"][0];
        for key in want.as_object().unwrap().keys() {
            assert!(got.get(key).is_some(), "known_to lacks {key}: {got}");
        }
        for key in a["value"].as_object().unwrap().keys() {
            assert!(r["value"].get(key).is_some(), "known_to lacks {key}");
        }
    }
    for c in fx["changes"].as_array().unwrap() {
        let r = send(&mut k, here(&c["request"]));
        assert_eq!(r["type"], "known_set", "{}: {r}", c["about"]);
    }
}

/// Asked with no time, known_to reads the campaign's now, else the latest
/// time any event speaks of or the universe's present, whichever is later,
/// never the origin (chart room, 24 Nov; one axis, TP2): a reveal made at
/// the present reads as made.
#[test]
fn with_no_time_known_to_reads_the_present() {
    let mut k = kernel();
    // With nothing dated past it, the unset clock is the universe's present.
    let r = send(
        &mut k,
        serde_json::json!({"op": "known_to", "address": BASE}),
    );
    assert_eq!(r["value"]["at_s"], crate::clock::present_s(), "{r}");
    let now: i64 = crate::clock::present_s() + 86_400;
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "gm_only"}),
    );
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "known", "at_s": now}),
    );
    let r = send(
        &mut k,
        serde_json::json!({"op": "known_to", "address": BASE}),
    );
    assert_eq!(r["value"]["at_s"], now, "{r}");
    assert_eq!(r["value"]["audiences"][0]["landmark"], "known", "{r}");
    // A campaign clock, once set, is what "now" means.
    let r = send(
        &mut k,
        serde_json::json!({"op": "set_campaign_now", "at_s": 5}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let r = send(
        &mut k,
        serde_json::json!({"op": "known_to", "address": BASE}),
    );
    assert_eq!(r["value"]["at_s"], 5, "{r}");
    assert_eq!(r["value"]["audiences"][0]["landmark"], "gm_only", "{r}");
}

/// A role made on the Switchboard is not in the record's seats: the GM's
/// screen names it, and it has a row beside the table's.
#[test]
fn a_role_the_table_has_now_gets_a_row_of_its_own() {
    let mut k = kernel();
    set(
        &mut k,
        serde_json::json!({"address": TARN, "landmark": "known"}),
    );
    set(
        &mut k,
        serde_json::json!({"address": TARN, "landmark": "gm_only", "audience": "scout"}),
    );
    let ask = |k: &mut crate::Kernel, roles: serde_json::Value| {
        send(
            k,
            serde_json::json!({"op": "known_to", "address": TARN, "at_s": 1, "roles": roles}),
        )
    };
    let r = ask(
        &mut k,
        serde_json::json!([{"audience": "everyone", "label": "x"}, {"audience": "scout", "label": "Scouts"}, {"audience": "gm", "label": "Me"}]),
    );
    let rows: Vec<(&str, &str, &str)> = r["value"]["audiences"]
        .as_array()
        .unwrap()
        .iter()
        .map(|a| {
            let s = |f: &str| a[f].as_str().unwrap();
            (s("audience"), s("label"), s("landmark"))
        })
        .collect();
    assert_eq!(
        rows,
        [
            ("everyone", "The table", "known"),
            ("scout", "Scouts", "gm_only")
        ]
    );
    let r = ask(
        &mut k,
        serde_json::json!([{"audience": "Not A Name!", "label": "x"}]),
    );
    assert_eq!(r["code"], "bad_audience", "{r}");
}

/// Tarn's people as one audience's scene has them.
fn people(k: &mut crate::Kernel, audience: &str, at: i64) -> serde_json::Value {
    let r = send(
        k,
        serde_json::json!({"op":"scene","audience":audience,"scope":TARN,"at_s":at}),
    );
    let subjects = r["scene"]["subjects"].as_array().unwrap().clone();
    let tarn = subjects.iter().find(|s| s["address"] == TARN);
    tarn.and_then(|s| {
        let facts = s["facts"].as_array().unwrap();
        facts
            .iter()
            .find(|f| f["field"] == "settlements.population")
    })
    .cloned()
    .unwrap_or_default()
}

/// SV5: what they are told stands in the true value's place, unmarked, for as
/// long as the thing behind it is a secret, and the true value is never sent.
#[test]
fn a_cover_story_is_told_until_what_it_hides_is_shown() {
    let mut k = kernel();
    let f = "settlements.population";
    set(
        &mut k,
        serde_json::json!({"address": TARN, "landmark": "known"}),
    );
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "gm_only"}),
    );
    let plain = people(&mut k, T, 0);
    assert_eq!(plain["value"], 31337);
    let r = set(
        &mut k,
        serde_json::json!({"address": TARN, "field": f, "landmark": null,
            "told": {"value": 40, "until": BASE}, "from_s": 100, "at_s": 100}),
    );
    // Dated: not before it was said, and the same shape as the true one.
    assert_eq!(people(&mut k, T, 99), plain);
    let mut like = plain.clone();
    like["value"] = 40.into();
    assert_eq!(people(&mut k, T, 100), like);
    assert!(!wire(&mut k, 100).contains("31337"));
    // The GM has the true one, and is told what the table is told.
    assert_eq!(people(&mut k, "gm", 100)["value"], 31337);
    let t = known(&mut k, TARN, None, 100);
    assert_eq!(
        t["cover"],
        serde_json::json!([{"field": f, "told": "40", "value": 40, "set_for": T, "until": BASE}])
    );
    // It ends the moment the base is shown, with nothing more to do.
    set(
        &mut k,
        serde_json::json!({"address": BASE, "landmark": "known", "from_s": 200, "at_s": 200}),
    );
    assert_eq!(people(&mut k, T, 199), like);
    assert_eq!(people(&mut k, T, 200), plain);
    assert_eq!(
        known(&mut k, TARN, None, 200)["cover"],
        serde_json::json!([])
    );
    // And Undo takes it back as if it had not been said.
    let u = send(
        &mut k,
        serde_json::json!({"op": "undo_known", "undo": r["undo"], "at_s": 150}),
    );
    assert_eq!(u["type"], "known_set", "{u}");
    assert_eq!(people(&mut k, T, 150), plain);
}

/// A cover for the table holds for a seat with no setting of its own, a
/// field set by hand ends one, and a thing kept back tells no story.
#[test]
fn a_cover_for_the_table_gives_way_to_a_seats_own_setting() {
    let mut k = kernel();
    let f = "settlements.population";
    let tell = serde_json::json!({"address": TARN, "field": f, "landmark": null,
        "audience": T, "told": {"value": "a few"}});
    for who in [T, "crew"] {
        set(
            &mut k,
            serde_json::json!({"address": TARN, "landmark": "known", "audience": who}),
        );
    }
    set(&mut k, tell.clone());
    assert_eq!(people(&mut k, T, 0)["value"], "a few");
    assert_eq!(people(&mut k, "crew", 0)["value"], "a few");
    assert_eq!(known(&mut k, TARN, None, 0)["cover"][0]["set_for"], T);
    set(
        &mut k,
        serde_json::json!({"address": TARN, "field": f, "landmark": "known", "audience": "crew"}),
    );
    assert_eq!(people(&mut k, "crew", 0)["value"], 31337);
    assert_eq!(people(&mut k, T, 0)["value"], "a few");
    set(
        &mut k,
        serde_json::json!({"address": TARN, "field": f, "landmark": null, "audience": T}),
    );
    assert_eq!(people(&mut k, T, 0)["value"], 31337);
    set(&mut k, tell);
    set(
        &mut k,
        serde_json::json!({"address": TARN, "landmark": "gm_only"}),
    );
    assert!(people(&mut k, T, 0).is_null());
    let r = send(
        &mut k,
        serde_json::json!({"op": "set_known", "audience": T, "address": TARN, "landmark": null,
            "told": {"value": 1}, "at_s": 0}),
    );
    assert_eq!(r["code"], "bad_field", "{r}");
}
