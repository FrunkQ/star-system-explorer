//! TG1: tag declarations, the load-time check, campaign tags, exclusive
//! groups and the reserved economy names (tags design sections 4 and 7).

use std::path::PathBuf;

fn root() -> PathBuf {
    PathBuf::from(env!("CARGO_MANIFEST_DIR")).join("../..")
}
fn pack(p: &str) -> serde_json::Value {
    serde_json::from_str(&std::fs::read_to_string(root().join(p)).unwrap()).unwrap()
}
fn send(k: &mut crate::Kernel, v: serde_json::Value) -> serde_json::Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}
fn without(mut p: serde_json::Value, tag: &str) -> serde_json::Value {
    let ts = p["provides"]["other"]["tags"]["tags"]
        .as_array_mut()
        .unwrap();
    ts.retain(|t| t["id"] != tag);
    p
}
fn load(k: &mut crate::Kernel, packs: Vec<serde_json::Value>) -> serde_json::Value {
    send(k, serde_json::json!({"op": "load_stack", "packs": packs}))
}

#[test]
fn an_undeclared_tag_is_refused_where_it_is_named() {
    let mut k = crate::Kernel::new();
    let base = pack("packs/base-physics/pack.json");
    let rules = pack("tests/fixtures/sift/rules-pack.json");
    let templates = pack("tests/fixtures/packs/rpg-templates.json");
    let triggers = pack("tests/fixtures/packs/rpg-rules.json");
    let mut views = pack("tests/fixtures/packs/tarn-observe.json");
    // Its long-range view replaces the record pack's, said out loud (the by-id rule, SD1).
    views["replaces"] = serde_json::json!([{"flow": "observe/views/long-range", "pack": "test.rpg-record", "range": "^0.1"}]);
    let record = pack("tests/fixtures/packs/rpg-record.json");
    let all = vec![
        base.clone(),
        record.clone(),
        rules.clone(),
        templates.clone(),
        triggers.clone(),
        views.clone(),
    ];
    let r = load(&mut k, all);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    // One undeclared tag each in a rule, a template, a trigger and a view.
    let mut views = without(views, "ancient-ruins");
    views["provides"]["other"]["observe"]["views"][0]["tags"] =
        serde_json::json!({"mode": "listed", "list": ["lost-colony"]});
    let r = load(
        &mut k,
        vec![
            base,
            record,
            without(rules, "roche-danger"),
            without(templates, "wreck"),
            without(triggers, "insult"),
            without(views, "lost-colony"),
        ],
    );
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let issues: Vec<&str> = r["issues"]
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|i| i.as_str())
        .collect();
    let named: Vec<&&str> = issues.iter().filter(|i| i.contains("names tag")).collect();
    // Four readers, plus the fixture's sifter, which reads the rule's tag too.
    assert_eq!(named.len(), 5, "{issues:#?}");
    for (pack, reader, tag) in [
        ("test.sift-rules", "rule", "roche-danger"),
        ("test.sift-rules", "sifter", "roche-danger"),
        ("test.rpg-templates", "template", "wreck"),
        ("test.rpg-rules", "trigger", "insult"),
        ("test.tarn-observe", "view", "lost-colony"),
    ] {
        assert!(
            named
                .iter()
                .any(|m| m.starts_with(&format!("{pack}: {reader} "))
                    && m.contains(&format!("names tag {tag},"))),
            "{pack} {reader} {tag}: {named:#?}"
        );
    }
}

#[test]
fn the_traveller_pack_loads_clean() {
    let mut k = crate::Kernel::new();
    let r = load(
        &mut k,
        vec![
            pack("packs/base-physics/pack.json"),
            pack("packs/base-manifest/pack.json"),
            pack("packs/traveller/pack.json"),
        ],
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let refs =
        crate::tags::references(&[
            serde_json::from_value(pack("packs/traveller/pack.json")).unwrap()
        ]);
    assert!(refs.len() > 80, "{}", refs.len());
}

#[test]
fn a_freely_typed_tag_joins_the_campaign_and_exclusive_groups_hold() {
    let mut k = crate::Kernel::new();
    let mut extra = pack("tests/fixtures/packs/rpg-rules.json");
    extra["id"] = "test.tag-groups".into();
    extra["provides"]["other"] = serde_json::json!({"tags": {
    "groups": [{"id": "allegiance", "label": "Allegiance", "exclusive": true}],
    "tags": [
        {"id": "allegiance.red", "label": "Red"},
        {"id": "allegiance.blue", "label": "Blue"},
        {"id": "mood.calm", "label": "Calm"}
    ]}});
    let r = load(&mut k, vec![pack("packs/base-physics/pack.json"), extra]);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        serde_json::json!({"op": "open_universe", "id": "tags", "seed": "tags"}),
    );
    let set = |k: &mut crate::Kernel, a: &str, tag: &str, v: bool| {
        send(
            k,
            serde_json::json!({"op": "set_authored", "edit": {
            "address": a, "field": format!("tag.{tag}"), "value": v, "occurred_at_s": 0}}),
        )
    };
    // Declared by the stack: nothing joins the campaign.
    let r = set(&mut k, "u:tags/sys:1", "mood.calm", true);
    assert_eq!(r["type"], "authored", "{r}");
    assert!(r.get("declared_tag").is_none(), "{r}");
    // Freely typed: it joins the campaign's own tags, once.
    let r = set(&mut k, "u:tags/sys:1", "smugglers-haven", true);
    assert_eq!(r["declared_tag"], "smugglers-haven", "{r}");
    let r = set(&mut k, "u:tags/sys:2", "smugglers-haven", true);
    assert!(r.get("declared_tag").is_none(), "{r}");
    let c = send(&mut k, serde_json::json!({"op": "campaign_tags"}));
    let tags = c["pack"]["tags"]["tags"].as_array().unwrap();
    assert_eq!(tags.len(), 1, "{c}");
    assert_eq!(tags[0]["id"], "smugglers-haven");
    assert_eq!(tags[0]["source"], "authored");
    assert!(
        tags[0].get("tier").is_none(),
        "GM-only by default (ruling 4)"
    );
    // The campaign's tags travel with the save.
    let ex = send(&mut k, serde_json::json!({"op": "export_chronicle"}));
    let mut k2 = crate::Kernel::new();
    send(
        &mut k2,
        serde_json::json!({"op": "import_chronicle", "export": ex["export"]}),
    );
    let c2 = send(&mut k2, serde_json::json!({"op": "campaign_tags"}));
    assert_eq!(c2["pack"]["tags"]["tags"], c["pack"]["tags"]["tags"]);
    // Exclusive: a second allegiance is refused; the same one again, or
    // after the first is taken off, is fine.
    assert_eq!(
        set(&mut k, "u:tags/sys:1", "allegiance.red", true)["type"],
        "authored"
    );
    let r = set(&mut k, "u:tags/sys:1", "allegiance.blue", true);
    assert_eq!(r["code"], "exclusive_tag", "{r}");
    assert_eq!(
        set(&mut k, "u:tags/sys:1", "allegiance.red", true)["type"],
        "authored"
    );
    assert_eq!(
        set(&mut k, "u:tags/sys:2", "allegiance.blue", true)["type"],
        "authored"
    );
    assert_eq!(
        set(&mut k, "u:tags/sys:1", "allegiance.red", false)["type"],
        "authored"
    );
    assert_eq!(
        set(&mut k, "u:tags/sys:1", "allegiance.blue", true)["type"],
        "authored"
    );
}

#[test]
fn the_economy_names_are_reserved_and_declarations_must_agree() {
    let mut k = crate::Kernel::new();
    let base = pack("packs/base-physics/pack.json");
    let mut p = pack("tests/fixtures/packs/rpg-rules.json");
    p["id"] = "test.tag-reserve".into();
    p["provides"]["other"] = serde_json::json!({
        "tags": {"groups": [{"id": "trade", "label": "Trade"}],
                 "tags": [{"id": "trade.luxury", "label": "Luxury"}]},
        "record": {"kept": [{"id": "economy.price", "shape": "number", "range": [0.0, 1.0], "default": 0, "tier": "scanned", "describes": "a price", "writers": ["gm"]}]}
    });
    let r = load(&mut k, vec![base.clone(), p.clone()]);
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let text = r["issues"].to_string();
    assert!(text.contains("tag group trade is reserved"), "{text}");
    assert!(
        text.contains("tag trade.luxury is in group trade"),
        "{text}"
    );
    // The economy pack itself may use them.
    p["id"] = "sse.economy".into();
    let r = load(&mut k, vec![base.clone(), p]);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    // Two packs may share a declaration word for word, not disagree.
    let a = |id: &str, label: &str| {
        let mut q = pack("tests/fixtures/packs/rpg-rules.json");
        q["id"] = id.into();
        q["provides"]["other"] =
            serde_json::json!({"tags": {"tags": [{"id": "ruin", "label": label}]}});
        q
    };
    let r = load(
        &mut k,
        vec![base.clone(), a("test.a", "Ruin"), a("test.b", "Ruin")],
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let r = load(
        &mut k,
        vec![base, a("test.a", "Ruin"), a("test.b", "Ancient ruin")],
    );
    assert!(
        r["issues"]
            .to_string()
            .contains("already declared differently by test.a"),
        "{r}"
    );
}

#[test]
fn a_physics_flow_that_reads_a_tag_is_refused() {
    let mut k = crate::Kernel::new();
    let base = pack("packs/base-physics/pack.json");
    let toy = pack("tests/fixtures/packs/base-toy.json");
    assert_eq!(
        load(&mut k, vec![base.clone(), toy.clone()])["type"],
        "stack_loaded"
    );
    for atom in ["world.has_tag", "world.read_kept", "world.who_holds"] {
        let mut bad = toy.clone();
        bad["provides"]["flows"][0]["nodes"]
            .as_array_mut()
            .unwrap()
            .push(serde_json::json!({"id": "cursed", "atom": atom, "config": {"tag": "cursed", "kind": "curse"}}));
        let r = load(&mut k, vec![base.clone(), bad]);
        assert_eq!(r["type"], "stack_rejected", "{r}");
        let text = r["issues"].to_string();
        assert!(
            text.contains(&format!(
                "sse.base-toy: flow toy.star-and-planet: node cursed reads {atom}"
            )),
            "{text}"
        );
    }
}

#[test]
fn fifty_tags_on_sol_change_no_resolved_fact() {
    let mut k = crate::Kernel::new();
    assert_eq!(
        load(&mut k, vec![pack("packs/base-time/pack.json")])["type"],
        "stack_loaded"
    );
    send(
        &mut k,
        serde_json::json!({"op": "open_universe", "id": "home", "seed": "home"}),
    );
    let save = include_str!("../../../tests/fixtures/v3/synthetic-sol.json");
    let r = send(
        &mut k,
        serde_json::json!({"op": "adopt", "import_v3": save}),
    );
    assert_eq!(r["type"], "adopted", "{r}");
    let sys = r["systems"][0].as_str().unwrap().to_string();
    let read = |k: &mut crate::Kernel| {
        let mut v = send(
            k,
            serde_json::json!({"op": "resolved_system", "system": sys}),
        );
        // The labels themselves are the only thing allowed to differ.
        for f in v["facts"].as_object_mut().unwrap().values_mut() {
            f.as_object_mut()
                .unwrap()
                .retain(|k, _| !k.starts_with("tag."));
        }
        for f in v["evidence"]
            .as_object_mut()
            .into_iter()
            .flat_map(|m| m.values_mut())
        {
            f.as_object_mut()
                .unwrap()
                .retain(|k, _| !k.starts_with("tag."));
        }
        v.as_object_mut().unwrap().remove("state_hash");
        v
    };
    let before = read(&mut k);
    let bodies: Vec<String> = before["facts"]
        .as_object()
        .unwrap()
        .keys()
        .cloned()
        .collect();
    assert!(!bodies.is_empty());
    let tag = |k: &mut crate::Kernel, i: usize, on: bool| {
        let r = send(
            k,
            serde_json::json!({"op": "set_authored", "edit": {
            "address": bodies[i % bodies.len()], "field": format!("tag.label-{i}"), "value": on, "occurred_at_s": 0}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    };
    for i in 0..50 {
        tag(&mut k, i, true);
    }
    assert_eq!(read(&mut k), before, "50 tags on");
    for i in 0..50 {
        tag(&mut k, i, false);
    }
    assert_eq!(read(&mut k), before, "50 tags off");
}

#[test]
fn the_gm_overrules_a_rule_tag_in_scenes_conditions_and_sifters() {
    let mut k = crate::Kernel::new();
    let r = load(
        &mut k,
        vec![
            pack("tests/fixtures/packs/tarn-observe.json"),
            pack("tests/fixtures/sift/rules-pack.json"),
        ],
    );
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        serde_json::json!({"op": "open_universe", "id": "kestrel", "seed": "k"}),
    );
    let body = "u:kestrel/sys:0/body:3";
    let set = |k: &mut crate::Kernel, a: &str, f: &str, v: serde_json::Value| {
        let r = send(
            k,
            serde_json::json!({"op": "set_authored", "edit": {
            "address": a, "field": f, "value": v, "occurred_at_s": 0}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    };
    for (f, v) in [
        ("planet.surface_temperature", serde_json::json!(290.0)),
        ("atmosphere.surface_pressure", serde_json::json!(1.0e5)),
        ("body.oceans", serde_json::json!(true)),
        ("atmosphere.partial_pressure.o2", serde_json::json!(2.0e4)),
        ("orbit.semi_major_axis", serde_json::json!(1.0e7)),
    ] {
        set(&mut k, body, f, v);
    }
    set(
        &mut k,
        "u:kestrel/sys:0",
        "body.roche_limit",
        serde_json::json!(2.0e7),
    );
    let scene_tags = |k: &mut crate::Kernel| {
        let s = send(
            k,
            serde_json::json!({"op": "scene", "audience": "gm", "scope": "u:kestrel", "at_s": 0}),
        );
        s["scene"]["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == body)
            .map(|x| x["tags"].clone())
            .unwrap_or_default()
    };
    let hits = |k: &mut crate::Kernel| {
        let r = send(
            k,
            serde_json::json!({"op": "sift", "sifters": ["moon-in-roche"], "at_s": 0}),
        );
        assert_eq!(r["type"], "sifted", "{r}");
        r["hits"].as_array().unwrap().len()
    };
    // The rules' answer: habitable, garden (which builds on habitable) and
    // inside the Roche zone, so the sifter fires.
    let derived = scene_tags(&mut k);
    assert_eq!(
        derived,
        serde_json::json!(["garden", "habitable", "roche-danger"])
    );
    assert_eq!(hits(&mut k), 1);
    // Held off: gone from the scene, from the rule that reads it (garden)
    // and from the sifter.
    set(&mut k, body, "tag.habitable", serde_json::json!(false));
    set(&mut k, body, "tag.roche-danger", serde_json::json!(false));
    assert_eq!(scene_tags(&mut k), serde_json::json!([]));
    assert_eq!(hits(&mut k), 0);
    // Forced on where no rule holds: shown, with the authored mark.
    set(
        &mut k,
        body,
        "planet.surface_temperature",
        serde_json::json!(500.0),
    );
    set(&mut k, body, "tag.habitable", serde_json::json!(true));
    assert_eq!(
        scene_tags(&mut k),
        serde_json::json!(["garden", "habitable"])
    );
    let u = k.universe.as_ref().unwrap();
    let state = u
        .chronicle
        .state_at(sse_chronicle::UniverseTime::seconds(0));
    let a: sse_core::Address = body.parse().unwrap();
    let f = &state.facts[&a];
    let subject = sse_sift::Subject {
        address: Some(a.clone()),
        facts: f.clone(),
        parent: state.facts[&a.parent().unwrap()].clone(),
        ..Default::default()
    };
    let t = k.observe.rules.apply_authored(
        &subject,
        &Default::default(),
        &sse_sift::authored_tags(f),
        None,
    );
    assert_eq!(t["habitable"].rule, sse_sift::AUTHORED);
    assert_eq!(t["habitable"].evidence[0].field, "tag.habitable");
    assert_eq!(
        t["garden"].rule, "garden.v1",
        "a rule still builds on a forced tag"
    );
    // Taking the authored facts away gives the rules' answer back.
    set(
        &mut k,
        body,
        "planet.surface_temperature",
        serde_json::json!(290.0),
    );
    set(&mut k, body, "tag.habitable", serde_json::Value::Null);
    set(&mut k, body, "tag.roche-danger", serde_json::Value::Null);
    assert_eq!(scene_tags(&mut k), derived);
    assert_eq!(hits(&mut k), 1);
}

/// TG5: tags level with facts in data views. One neutral marker one rung
/// short, nothing further; a per-object tier; one redaction point, walked
/// through every reply a player can be sent.
#[test]
fn hidden_tags_give_one_marker_and_a_gm_only_tag_reaches_no_player() {
    let tag = |id: &str| serde_json::json!({"id": id, "label": id});
    let view = |id: &str, tiers: &[&str]| {
        serde_json::json!({"id": id, "label": id, "show_tiers": tiers,
            "tags": {"mode": "all"}, "unknown_style": "placeholder"})
    };
    let observe = serde_json::json!({
        "format": "sse.pack/2",
        "id": "test.tg5-observe",
        "version": "0.1.0",
        "kind": ["game-system"],
        "kernel_range": "^0.1",
        "licence": "Apache-2.0",
        "provides": {"other": {
            "tags": {"groups": [], "tags": [
                tag("cache"), tag("wreck"), tag("cult"), tag("plot"), tag("beacon")]},
            "observe": {
                "disclosure": {
                    "fields": {"name": "obvious"},
                    "tags": {"cache": "surveyed", "wreck": "surveyed", "cult": "surveyed",
                             "plot": "secret", "beacon": "obvious"}
                },
                "views": [view("near", &["obvious", "scanned"]), view("far", &["obvious"])],
                "campaign": {"default_view": "near", "before": "far", "after": "near"}
            },
            "sifters": [{"id": "marked-world", "label": "a marked world", "applies_to": ["body"],
                "pattern": {"match": "facts", "when": {"if": "tag", "tag": "plot"}},
                "significance": {"persistence": {"from": "fixed", "s": 1.0},
                    "reach": {"from": "fixed", "n": 1}, "reversibility": 0.5}}]
        }}
    });
    let mut k = crate::Kernel::new();
    let r = load(&mut k, vec![pack("packs/base-physics/pack.json"), observe]);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        serde_json::json!({"op": "open_universe", "id": "tg5", "seed": "tg5"}),
    );
    let body = "u:tg5/sys:0/body:1";
    let set = |k: &mut crate::Kernel, f: &str, v: serde_json::Value| {
        let r = send(
            k,
            serde_json::json!({"op": "set_authored", "edit": {
                "address": body, "field": f, "value": v, "occurred_at_s": 0}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    };
    set(&mut k, "name", serde_json::json!("Halt"));
    for t in ["cache", "wreck", "cult", "plot", "beacon"] {
        set(&mut k, &format!("tag.{t}"), serde_json::json!(true));
    }
    let r = send(
        &mut k,
        serde_json::json!({"op": "grant", "address": body, "audience": "far-crew",
            "view": "far", "at_s": 0}),
    );
    assert_eq!(r["type"], "granted", "{r}");
    let r = send(
        &mut k,
        serde_json::json!({"op": "add_note", "address": body, "text": "a beacon calls here",
            "tags": ["beacon", "plot"], "audience": "everyone", "at_s": 0}),
    );
    assert!(r["type"] != "error", "{r}");
    let subject = |k: &mut crate::Kernel, audience: &str| {
        let r = send(
            k,
            serde_json::json!({"op": "scene", "audience": audience, "scope": "u:tg5", "at_s": 0}),
        );
        assert_eq!(r["type"], "scene", "{r}");
        r["scene"]["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == body)
            .cloned()
            .unwrap()
    };
    // One rung short: three hidden tags, one marker, and the marker is a bare
    // flag (no id, colour or count).
    let near = subject(&mut k, "crew");
    assert_eq!(near["tags"], serde_json::json!(["beacon"]), "{near}");
    assert_eq!(near["undisclosed"], serde_json::json!(true));
    // Two rungs short: nothing at all.
    let far = subject(&mut k, "far-crew");
    assert_eq!(far["tags"], serde_json::json!(["beacon"]), "{far}");
    assert!(far.get("undisclosed").is_none(), "{far}");
    // The GM sees every tag and no marker.
    let gm = subject(&mut k, "gm");
    assert_eq!(gm["tags"].as_array().unwrap().len(), 5);
    assert!(gm.get("undisclosed").is_none());
    // Per-object override: this world's cache is openly known, its wreck is
    // GM-only, its cult one rung up from obvious. The override is an
    // `observe.*` fact, so no scene shows it.
    set(
        &mut k,
        "observe.tag_tier.cache",
        serde_json::json!("scanned"),
    );
    set(
        &mut k,
        "observe.tag_tier.wreck",
        serde_json::json!("secret"),
    );
    let near = subject(&mut k, "crew");
    assert_eq!(near["tags"], serde_json::json!(["beacon", "cache"]));
    assert_eq!(near["undisclosed"], serde_json::json!(true));
    set(
        &mut k,
        "observe.tag_tier.cult",
        serde_json::json!("scanned"),
    );
    let far = subject(&mut k, "far-crew");
    assert_eq!(far["undisclosed"], serde_json::json!(true), "{far}");
    let near = subject(&mut k, "crew");
    assert_eq!(near["tags"], serde_json::json!(["beacon", "cache", "cult"]));
    assert!(near.get("undisclosed").is_none(), "{near}");
    // The GM-only tag reaches no player: every reply a player can be sent,
    // walked for its name.
    for audience in ["crew", "far-crew"] {
        let replies = [
            serde_json::json!({"op": "scene", "audience": audience, "scope": "u:tg5", "at_s": 0}),
            serde_json::json!({"op": "disclosures", "audience": audience, "at_s": 0}),
            serde_json::json!({"op": "sift", "audience": audience, "at_s": 0}),
            serde_json::json!({"op": "sift", "audience": audience, "at_s": 0,
                "sifters": ["marked-world"]}),
        ];
        for q in replies {
            let r = send(&mut k, q.clone());
            assert!(r["type"] != "error", "{q}: {r}");
            if r["type"] == "sifted" {
                assert_eq!(r["hits"], serde_json::json!([]), "{q}: {r}");
            }
            let text = r.to_string();
            for secret in ["plot", "wreck", "observe.tag_tier"] {
                assert!(!text.contains(secret), "{q} leaks {secret}: {text}");
            }
        }
    }
    // The GM's own sift finds it.
    let r = send(
        &mut k,
        serde_json::json!({"op": "sift", "at_s": 0, "sifters": ["marked-world"]}),
    );
    assert_eq!(r["hits"].as_array().map(Vec::len), Some(1), "{r}");
    // The note still reaches players, with only the tags they may see.
    let near = subject(&mut k, "crew");
    assert_eq!(near["notes"][0]["tags"], serde_json::json!(["beacon"]));
}

/// TG10b: a tag on a thing is told to one role, or kept from one, whatever
/// the rest know; taken back, that role is as the rest again.
#[test]
fn a_tag_is_told_to_one_role_and_kept_from_another() {
    let mut k = crate::known_tests::kernel();
    let a = crate::known_tests::TARN;
    let ok = |k: &mut crate::Kernel, q: serde_json::Value, kind: &str| {
        let r = send(k, q);
        assert_eq!(r["type"], kind, "{r}");
        r
    };
    let set = |k: &mut crate::Kernel, f: &str, v: serde_json::Value| {
        ok(
            k,
            serde_json::json!({"op": "set_authored", "edit": {
                "address": a, "field": f, "value": v, "occurred_at_s": 0}}),
            "authored",
        );
    };
    set(&mut k, "tag.owner.red", serde_json::json!(true));
    let told = |k: &mut crate::Kernel, who: &str, to: serde_json::Value| {
        ok(
            k,
            serde_json::json!({"op": "set_known", "address": a, "audience": who,
                "field": "tag.owner.red", "landmark": to, "at_s": 0}),
            "known_set",
        );
    };
    for who in ["navigator", "gunner"] {
        ok(
            &mut k,
            serde_json::json!({"op": "set_known", "address": a, "audience": who,
                "landmark": "known", "at_s": 0}),
            "known_set",
        );
    }
    let sees = |k: &mut crate::Kernel| -> Vec<bool> {
        let rows = ok(
            k,
            serde_json::json!({"op": "known_to", "address": a, "field": "tag.owner.red", "at_s": 0,
                "roles": [{"audience": "navigator", "label": "Navigator"},
                    {"audience": "gunner", "label": "Gunner"}]}),
            "known_to",
        );
        ["navigator", "gunner"]
            .iter()
            .map(|who| {
                let r = ok(
                    k,
                    serde_json::json!({"op": "scene", "audience": who, "scope": "u:kestrel", "at_s": 0}),
                    "scene",
                );
                let on = r.to_string().contains("owner.red");
                let row = rows["value"]["audiences"].as_array().unwrap();
                let row = row.iter().find(|x| x["audience"] == *who).unwrap();
                assert_eq!(row["landmark"] == "known", on, "{who}: {row}");
                on
            })
            .collect()
    };
    let read = |k: &mut crate::Kernel| {
        let r = ok(
            k,
            serde_json::json!({"op": "tags_in", "scope": a}),
            "tags_read",
        );
        r["tags"]["things"][a]["on"][0]["told"].clone()
    };
    assert_eq!(sees(&mut k), [false, false], "a new tag is the GM's alone");
    assert!(read(&mut k).is_null());
    told(&mut k, "navigator", "known".into());
    assert_eq!(sees(&mut k), [true, false]);
    assert_eq!(read(&mut k), serde_json::json!({"navigator": true}));
    // Told to everyone, and kept from one.
    set(
        &mut k,
        "observe.tag_tier.owner.red",
        serde_json::json!("obvious"),
    );
    told(&mut k, "gunner", "gm_only".into());
    assert_eq!(sees(&mut k), [true, false]);
    assert_eq!(
        read(&mut k),
        serde_json::json!({"gunner": false, "navigator": true})
    );
    told(&mut k, "gunner", serde_json::Value::Null);
    assert_eq!(sees(&mut k), [true, true]);
}

/// TG10: one read gives the screens everything about tags: what put each one
/// there with the facts it read, what the GM holds off, who knows it, and the
/// labels, groups and colours in force. The campaign's own tags are edited in
/// place; a pack's are the pack's.
#[test]
fn tags_are_read_with_why_and_who_and_the_campaigns_own_are_edited() {
    let mut k = crate::Kernel::new();
    let mut extra = pack("tests/fixtures/packs/rpg-rules.json");
    extra["id"] = "test.tg10".into();
    extra["provides"]["other"] = serde_json::json!({
        "tags": {"groups": [{"id": "hook", "label": "Hooks"}],
            "tags": [{"id": "hook.heavy", "label": "heavy", "why": "over two Earths", "tier": "scanned"}]},
        "tag_rules": [{"id": "hook.heavy.v1", "tag": "hook.heavy", "applies_to": ["body"],
            "when": {"if": "range", "field": "body.mass", "min": 1.2e25}}]});
    let r = load(&mut k, vec![pack("packs/base-physics/pack.json"), extra]);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    send(
        &mut k,
        serde_json::json!({"op": "open_universe", "id": "t", "seed": "t"}),
    );
    let (a, b) = ("u:t/sys:1/body:a", "u:t/sys:1/body:b");
    let set = |k: &mut crate::Kernel, a: &str, f: &str, v: serde_json::Value| {
        let r = send(
            k,
            serde_json::json!({"op": "set_authored", "edit": {
                "address": a, "field": f, "value": v, "occurred_at_s": 0}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    };
    let read = |k: &mut crate::Kernel, scope: &str| {
        send(k, serde_json::json!({"op": "tags_in", "scope": scope}))["tags"].clone()
    };
    set(&mut k, a, "body.mass", serde_json::json!(2.0e25));
    set(&mut k, b, "body.mass", serde_json::json!(1.0e24));
    set(&mut k, b, "tag.haunted", serde_json::json!(true));
    set(&mut k, b, "name.common", serde_json::json!("Orme"));
    let t = read(&mut k, "u:t/sys:1");
    assert_eq!(t["things"][b]["name"], "Orme");
    let on = &t["things"][a]["on"][0];
    assert_eq!(on["tag"], "hook.heavy", "{t}");
    assert_eq!(on["by"], "rule");
    assert_eq!(on["why"][0]["field"], "body.mass");
    assert_eq!(on["why"][0]["value"], 2.0e25);
    // With no data views there is no pack tier to read: the plain ladder's.
    let mine = &t["things"][b]["on"][0];
    assert_eq!(
        (&mine["tag"], &mine["by"]),
        (&"haunted".into(), &"gm".into())
    );
    assert_eq!(mine["tier"], "secret", "a new tag is the GM's alone");
    assert_eq!(t["tiers"][0], "obvious");
    let decl = |t: &serde_json::Value, id: &str| {
        let l = t["tags"].as_array().unwrap();
        l.iter().find(|x| x["id"] == id).cloned().unwrap()
    };
    assert_eq!(decl(&t, "hook.heavy")["group"], "hook");
    assert_eq!(decl(&t, "hook.heavy")["why"], "over two Earths");
    assert_eq!(decl(&t, "haunted")["pack"], "campaign");
    // The scope is the thing asked for and what is in it, no more.
    assert!(read(&mut k, b)["things"].get(a).is_none());

    // Held off, then left to its rule again.
    set(&mut k, a, "tag.hook.heavy", serde_json::json!(false));
    let t = read(&mut k, a);
    assert_eq!(
        t["things"][a],
        serde_json::json!({"on": [], "held": ["hook.heavy"]})
    );
    set(&mut k, a, "tag.hook.heavy", serde_json::json!(null));
    assert_eq!(read(&mut k, a)["things"][a]["on"][0]["by"], "rule");
    // Told to everyone, on this thing alone.
    set(
        &mut k,
        b,
        "observe.tag_tier.haunted",
        serde_json::json!("obvious"),
    );
    let t = read(&mut k, b);
    assert_eq!(t["things"][b]["on"][0]["tier"], "obvious", "{t}");
    assert_eq!(t["things"][b]["on"][0]["set_tier"], true);
    // A tag in a group has a dot in its name: as good a name as any.
    set(
        &mut k,
        a,
        "observe.tag_tier.hook.heavy",
        serde_json::json!("secret"),
    );
    assert_eq!(read(&mut k, a)["things"][a]["on"][0]["tier"], "secret");
    // Taken off: nothing is left to say of it.
    set(&mut k, b, "tag.haunted", serde_json::json!(false));
    assert!(read(&mut k, b)["things"].get(b).is_none());

    let edit = |k: &mut crate::Kernel, v: serde_json::Value| {
        let mut q = serde_json::json!({"op": "edit_tag"});
        q.as_object_mut()
            .unwrap()
            .extend(v.as_object().unwrap().clone());
        send(k, q)
    };
    let r = edit(
        &mut k,
        serde_json::json!({"id": "haunted", "label": "Haunted house",
        "colour": "#2F8F83", "group": "story", "group_label": "Story"}),
    );
    assert_eq!(r["type"], "tag_edited", "{r}");
    let r = edit(&mut k, serde_json::json!({"id": "haunted", "gone": true}));
    assert_eq!(
        r["tag"]["label"], "Haunted house",
        "what is left out stays: {r}"
    );
    let t = read(&mut k, b);
    let d = decl(&t, "haunted");
    assert_eq!(d["colour"], "#2f8f83");
    assert_eq!(d["group"], "story");
    assert_eq!(d["gone"], true);
    assert!(t["groups"]
        .as_array()
        .unwrap()
        .iter()
        .any(|g| g["label"] == "Story" && g["pack"] == "campaign"));
    for (q, why) in [
        (
            serde_json::json!({"id": "hook.heavy", "label": "x"}),
            "belongs to the pack",
        ),
        (
            serde_json::json!({"id": "haunted", "colour": "red"}),
            "#rrggbb",
        ),
        (
            serde_json::json!({"id": "haunted", "group": "nowhere"}),
            "give it a label",
        ),
        (serde_json::json!({"id": "trade.salt"}), "reserved"),
        (serde_json::json!({"id": "two words"}), "no spaces"),
    ] {
        let r = edit(&mut k, q);
        assert_eq!(r["type"], "error", "{r}");
        assert!(r["message"].as_str().unwrap().contains(why), "{r}");
    }
    // TG16: a group's colour and image are its tags' until one has its own.
    let group = |k: &mut crate::Kernel, v: serde_json::Value| {
        let mut q = serde_json::json!({"op": "edit_tag_group"});
        q.as_object_mut()
            .unwrap()
            .extend(v.as_object().unwrap().clone());
        send(k, q)
    };
    let r = group(
        &mut k,
        serde_json::json!({"id": "story", "colour": "#FFFFFF", "carries": {"image": "asset:a"}}),
    );
    assert_eq!(r["group"]["colour"], "#ffffff", "{r}");
    assert_eq!(r["group"]["carries"]["image"], "asset:a");
    // A pack's group and a pack's tag wear what the GM gives them; their words stay the pack's.
    let r = group(
        &mut k,
        serde_json::json!({"id": "hook", "colour": "#101010"}),
    );
    assert_eq!(r["group"]["label"], "Hooks", "{r}");
    let r = edit(
        &mut k,
        serde_json::json!({"id": "hook.heavy", "colour": "#202020"}),
    );
    assert_eq!(r["tag"]["colour"], "#202020", "{r}");
    let t = read(&mut k, b);
    assert_eq!(decl(&t, "hook.heavy")["colour"], "#202020");
    assert_eq!(decl(&t, "hook.heavy")["pack"], "test.tg10");
    let c = send(&mut k, serde_json::json!({"op": "campaign_tags"}));
    assert_eq!(
        c["pack"]["worn"],
        serde_json::json!({"hook.heavy": {"colour": "#202020"}}),
        "what the campaign put on a pack's tag, and no other: {c}"
    );
    let r = edit(
        &mut k,
        serde_json::json!({"id": "hook.heavy", "colour": ""}),
    );
    assert!(r["tag"].get("colour").is_none(), "{r}");
    let r = edit(&mut k, serde_json::json!({"id": "haunted", "colour": ""}));
    assert!(r["tag"].get("colour").is_none(), "back to its group's: {r}");
    for q in [
        serde_json::json!({"id": "nowhere", "colour": "#000000"}),
        serde_json::json!({"id": "story", "colour": "white"}),
        serde_json::json!({"id": "story", "carries": {"image": "https://x.example/a.png"}}),
        serde_json::json!({"id": "story", "carries": {"Image": "asset:a"}}),
    ] {
        assert_eq!(group(&mut k, q.clone())["type"], "error", "{q}");
    }
    // They travel with the save.
    let ex = send(&mut k, serde_json::json!({"op": "export_chronicle"}));
    let mut k2 = crate::Kernel::new();
    send(
        &mut k2,
        serde_json::json!({"op": "import_chronicle", "export": ex["export"]}),
    );
    let c = send(&mut k2, serde_json::json!({"op": "campaign_tags"}));
    assert_eq!(c["pack"]["tags"]["groups"][0]["id"], "story", "{c}");
    assert_eq!(c["pack"]["tags"]["tags"][0]["label"], "Haunted house");
}
