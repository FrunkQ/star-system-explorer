//! The walker (PS2) and the pack it makes. Cases from the design's check
//! line: a ship from a draft set gives its parts as "comes along" and the
//! standard parts as used; a key with no row goes only as a whole pack.
use crate::keys;
use crate::layering::things;
use crate::push::{ids_at, make_pack, plan, Place, PushMeta, Source};
use crate::PackManifest;
use serde_json::{json, Value as J};

fn source(id: &str, place: Place, other: J) -> Source {
    Source {
        id: id.into(),
        version: "1.2.0".into(),
        fingerprint: format!("{id}@1.2.0#abc"),
        licence: "CC-BY-4.0".into(),
        place,
        other,
    }
}

fn part(id: &str, extra: J) -> J {
    let mut p = json!({"id": id, "name": id, "kind": "tank"});
    if let (Some(m), Some(e)) = (p.as_object_mut(), extra.as_object()) {
        m.extend(e.clone());
    }
    p
}

fn design(id: &str, parts: &[&str]) -> J {
    json!({
        "format": "sse.design/1",
        "id": id,
        "name": id,
        "made": {"build": {"format": "sse.build/1", "parts":
            parts.iter().enumerate().map(|(i, p)| json!({"key": format!("k{i}"), "part": p})).collect::<Vec<_>>()}},
        "parts_from": [{"id": "local.frontier", "version": "0.0.1"}],
        "fit_out": {"fittings": {"seat": 2}}
    })
}

/// The app's standard parts, a store pack of drives, a file pack, and a
/// draft set holding one ship and the parts it uses.
fn yard() -> Vec<Source> {
    vec![
        source(
            "sse.base-parts",
            Place::App,
            json!({"palette": {
                "eras": [{"id": "pioneers", "level": 2}],
                "parts": [part("tank-4m", json!({})), part("engine-rl10", json!({}))],
                "fittings": [{"id": "seat", "name": "seat"}]
            }}),
        ),
        source(
            "kestrel.drives",
            Place::Store,
            json!({"palette": {"parts": [part("kestrel.torch", json!({}))]}}),
        ),
        source(
            "old.fleet",
            Place::File,
            json!({"palette": {"parts": [part("old.hull", json!({}))]}}),
        ),
        source(
            "local.frontier",
            Place::Mine,
            json!({
                "palette": {
                    "eras": [{"id": "local.frontier-era", "level": 6}],
                    "parts": [
                        part("local.ring", json!({"era": "local.frontier-era", "engine": "engine-rl10"})),
                        part("local.spare", json!({}))
                    ]
                },
                "designs": [design("local.wayfarer", &["local.ring", "tank-4m", "kestrel.torch"])],
                "postcard_sets": [{"id": "local.views", "name": "Views"}]
            }),
        ),
    ]
}

#[test]
fn ids_are_read_at_each_kind_of_path() {
    let d = design("x.a", &["p1", "p2"]);
    assert_eq!(ids_at(&d, "made.build.parts[].part"), ["p1", "p2"]);
    assert_eq!(ids_at(&d, "fit_out.fittings{}"), ["seat"]);
    assert_eq!(ids_at(&d, "made.of"), Vec::<String>::new());
    assert_eq!(
        ids_at(&json!({"m": {"a": {"x": "1"}, "b": {"x": "2"}}}), "m*.x"),
        ["1", "2"]
    );
    assert_eq!(ids_at(&json!({"t": ["a", "b"]}), "t"), ["a", "b"]);
}

#[test]
fn a_ship_from_a_draft_set_brings_its_own_parts_and_names_the_rest() {
    let s = yard();
    let p = plan(&s, &["designs/local.wayfarer".into()]);
    let goes: Vec<&str> = p.goes.iter().map(|i| i.thing.as_str()).collect();
    assert_eq!(goes, ["designs/local.wayfarer"]);
    let comes: Vec<(&str, &str)> = p
        .comes
        .iter()
        .map(|i| (i.thing.as_str(), i.by.as_deref().unwrap_or("")))
        .collect();
    assert_eq!(
        comes,
        [
            ("palette/parts/local.ring", "designs/local.wayfarer"),
            (
                "palette/eras/local.frontier-era",
                "palette/parts/local.ring"
            ),
        ]
    );
    // The part nobody uses stays home: it is not in the plan at all.
    assert!(!format!("{p:?}").contains("local.spare"));
    // Standard parts are used, never copied; the ring's engine is one.
    assert_eq!(
        p.standard["sse.base-parts"],
        [
            "palette/parts/tank-4m",
            "palette/fittings/seat",
            "palette/parts/engine-rl10"
        ]
    );
    // The store's drive is a need at the version in use.
    assert_eq!(p.needs.len(), 1);
    assert_eq!(p.needs[0].pack, "kestrel.drives");
    assert_eq!(p.needs[0].version, "1.2.0");
    assert_eq!(p.needs[0].things, ["palette/parts/kestrel.torch"]);
    assert!(p.stays.is_empty() && p.whole_only.is_empty());
}

#[test]
fn someone_elses_file_stays_and_says_why() {
    let mut s = yard();
    s[3].other["designs"][0]["made"]["build"]["parts"]
        .as_array_mut()
        .unwrap()
        .push(json!({"key": "h", "part": "old.hull"}));
    let p = plan(&s, &["designs/local.wayfarer".into()]);
    assert_eq!(p.stays.len(), 1);
    assert_eq!(p.stays[0].thing, "palette/parts/old.hull");
    assert_eq!(p.stays[0].pack.as_deref(), Some("old.fleet"));
    assert!(p.stays[0].why.contains("came from a file"));
}

#[test]
fn a_missing_part_stays_as_missing() {
    let mut s = yard();
    s[3].other["designs"][0]["made"]["build"]["parts"][0]["part"] = json!("local.gone");
    let p = plan(&s, &["designs/local.wayfarer".into()]);
    assert_eq!(p.stays[0].thing, "palette/parts/local.gone");
    assert!(p.stays[0].why.contains("not in any open pack"));
}

#[test]
fn a_key_with_no_row_goes_only_as_a_whole_pack() {
    let s = yard();
    let p = plan(&s, &["postcard_sets/local.views".into()]);
    assert_eq!(p.whole_only, ["postcard_sets"]);
    assert!(make_pack(&s, &p, &meta())
        .unwrap_err()
        .contains("only as a whole pack"));
    let w = plan(&s, &["pack:local.frontier".into()]);
    let made = make_pack(&s, &w, &meta()).unwrap();
    assert_eq!(
        made.pack["provides"]["other"]["postcard_sets"][0]["id"],
        "alex.views"
    );
    assert_eq!(w.whole, ["local.frontier"]);
    assert!(w.whole_only.is_empty());
    // A whole pack still walks out of itself: the store drive is a need.
    assert_eq!(w.needs[0].pack, "kestrel.drives");
    // Someone else's pack cannot be picked whole.
    let f = plan(&s, &["pack:old.fleet".into()]);
    assert!(f.whole.is_empty() && f.stays[0].why.contains("came from a file"));
}

#[test]
fn a_thing_already_on_the_store_is_a_need_not_a_copy() {
    let s = yard();
    let p = plan(&s, &["palette/parts/kestrel.torch".into()]);
    assert!(p.goes.is_empty());
    assert_eq!(p.needs[0].pack, "kestrel.drives");
}

fn meta() -> PushMeta {
    PushMeta {
        id: "alex.frontier".into(),
        version: "0.1.0".into(),
        title: Some("Frontier Yards".into()),
        ..PushMeta::default()
    }
}

#[test]
fn the_pack_made_renames_drafts_under_the_makers_name_and_loads() {
    let s = yard();
    let p = plan(&s, &["designs/local.wayfarer".into()]);
    let made = make_pack(&s, &p, &meta()).unwrap();
    let pk = &made.pack;
    assert_eq!(pk["format"], "sse.pack/2");
    assert_eq!(pk["id"], "alex.frontier");
    assert_eq!(pk["licence"], "CC-BY-4.0");
    assert_eq!(
        pk["requires"],
        json!([{"id": "kestrel.drives", "range": "^1.2.0"}])
    );
    let other = &pk["provides"]["other"];
    assert_eq!(other["designs"][0]["id"], "alex.wayfarer");
    // The design's own references follow the rename; standard ids do not.
    let parts: Vec<&str> = other["designs"][0]["made"]["build"]["parts"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x["part"].as_str().unwrap())
        .collect();
    assert_eq!(parts, ["alex.ring", "tank-4m", "kestrel.torch"]);
    assert_eq!(other["palette"]["parts"][0]["era"], "alex.frontier-era");
    assert_eq!(other["palette"]["eras"][0]["id"], "alex.frontier-era");
    // The pin to the draft set now points at this pack.
    assert_eq!(
        other["designs"][0]["parts_from"],
        json!([{"id": "alex.frontier", "version": "0.1.0"}])
    );
    assert_eq!(made.renamed["local.wayfarer"], "alex.wayfarer");
    assert_eq!(made.renamed.len(), 3);
    // It reads as what it carries.
    let m = PackManifest::from_value(pk).unwrap();
    assert_eq!(m.kind, vec![crate::PackKind::Universe]);
}

#[test]
fn a_pack_never_goes_out_under_a_device_name_or_empty() {
    let s = yard();
    let p = plan(&s, &["designs/local.wayfarer".into()]);
    for id in ["local.frontier", "campaign.x", "Frontier"] {
        let m = PushMeta {
            id: id.into(),
            ..meta()
        };
        assert!(make_pack(&s, &p, &m).is_err(), "{id}");
    }
    let none = plan(&s, &["palette/parts/tank-4m".into()]);
    assert!(make_pack(&s, &none, &meta())
        .unwrap_err()
        .contains("nothing to send"));
}

#[test]
fn credit_and_figures_are_in_the_fingerprint() {
    let s = yard();
    let p = plan(&s, &["designs/local.wayfarer".into()]);
    let base = make_pack(&s, &p, &meta()).unwrap().pack;
    let fp = |v: &J| PackManifest::from_value(v).unwrap().fingerprint();
    let mut credited = meta();
    credited.built_on = vec![crate::label::BuiltOn {
        pack: "kestrel.drives".into(),
        version: "1.2.0".into(),
        licence: "CC-BY-SA-4.0".into(),
        ..Default::default()
    }];
    let c = make_pack(&s, &p, &credited).unwrap().pack;
    assert_eq!(c["about"]["built_on"][0]["pack"], "kestrel.drives");
    assert_ne!(fp(&base), fp(&c));
    let mut figured = meta();
    figured.figures.insert(
        "designs/alex.wayfarer".into(),
        [("wet_t".to_string(), 410.0)].into(),
    );
    let f = make_pack(&s, &p, &figured).unwrap().pack;
    assert_ne!(fp(&base), fp(&f));
    figured
        .figures
        .get_mut("designs/alex.wayfarer")
        .unwrap()
        .insert("wet_t".into(), 411.0);
    assert_ne!(fp(&f), fp(&make_pack(&s, &p, &figured).unwrap().pack));
}

/// Every row names families that exist: its `to` keys are in the table, and
/// each `in` is a family `things()` yields for that key in a shipped pack.
#[test]
fn every_refers_to_row_names_real_families() {
    let root = concat!(env!("CARGO_MANIFEST_DIR"), "/../..");
    let mut shipped: Vec<J> = Vec::new();
    for dir in ["packs", "store-packs"] {
        for e in std::fs::read_dir(format!("{root}/{dir}"))
            .unwrap()
            .flatten()
        {
            if let Ok(t) = std::fs::read_to_string(e.path().join("pack.json")) {
                if let Ok(v) = serde_json::from_str::<J>(&t) {
                    shipped.push(v);
                }
            }
        }
    }
    let families = |key: &str| -> Vec<String> {
        let mut out = Vec::new();
        for p in &shipped {
            if let Some(v) = p["provides"]["other"].get(key) {
                out.extend(things(key, v).into_iter().map(|t| t.0));
            }
        }
        out.sort();
        out.dedup();
        out
    };
    let mut rows = 0;
    for k in keys::table() {
        for r in k.refers_to.iter().flatten() {
            rows += 1;
            for to in &r.to {
                let key = to.split('/').next().unwrap();
                assert!(
                    keys::key(key).is_some(),
                    "{}: refers to {to}, whose key is not in the table",
                    k.key
                );
            }
            if let Some(sub) = &r.within {
                let have = families(&k.key);
                let want = format!("{}/{sub}", k.key);
                assert!(
                    have.is_empty() || have.contains(&want),
                    "{}: `in: {sub}` is not a family any shipped pack has ({have:?})",
                    k.key
                );
            }
        }
    }
    assert!(rows >= 6, "the rows are read");
}

/// The goes list (PS1) is well formed: three answers only, every ask names
/// a tick that exists and every asks path is in the list, one default
/// licence. The app and the store read the same file.
#[test]
fn the_goes_list_is_well_formed() {
    let t: J = serde_json::from_str(include_str!("../push-goes.json")).unwrap();
    let ticks: Vec<&str> = t["ticks"]
        .as_array()
        .unwrap()
        .iter()
        .map(|x| x["id"].as_str().unwrap())
        .collect();
    for section in ["campaign", "pack"] {
        for (path, v) in t[section].as_object().unwrap() {
            let v = v.as_str().unwrap();
            assert!(
                ["goes", "asks", "stays"].contains(&v),
                "{section}.{path}: {v}"
            );
            if v == "asks" {
                let tick = t["asks"][path].as_str().unwrap_or_default();
                assert!(ticks.contains(&tick), "{path} asks with no tick");
            }
        }
    }
    for (path, tick) in t["asks"].as_object().unwrap() {
        assert_eq!(t["campaign"][path], "asks", "{path}");
        assert!(ticks.contains(&tick.as_str().unwrap()));
    }
    let licences = t["licences"].as_array().unwrap();
    assert_eq!(licences.iter().filter(|l| l["default"] == true).count(), 1);
    assert_eq!(
        licences.iter().find(|l| l["default"] == true).unwrap()["id"],
        crate::push::DEFAULT_LICENCE
    );
}
