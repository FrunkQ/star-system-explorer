//! SV8: the copy of the campaign an audience holds. Its bytes hold no word
//! of what they have not been told; what a screen reads from it is what the
//! GM's own machine would have shown them; and a change that is lost,
//! repeated or damaged is noticed.

use crate::known_tests::{kernel, send, set, TARN};
use crate::ships_told_tests::{knows, table, world, CREW, FERRY, LURK, SPIES};
use crate::sol_tests::{root, SOL};
use crate::Kernel;
use serde_json::{json, Value as J};

fn done(k: &mut Kernel, v: J, kind: &str) -> J {
    let r = send(k, v);
    assert_eq!(r["type"], kind, "{r}");
    r
}

fn made(k: &mut Kernel, ask: J) -> J {
    let mut q = json!({"op": "audience_copy"});
    q.as_object_mut()
        .unwrap()
        .extend(ask.as_object().unwrap().clone());
    done(k, q, "copy_made")
}

/// Everything in a copy a person could read, its parts opened.
fn readable(copy: &J) -> String {
    let mut out = copy.to_string();
    for p in copy["put"].as_array().unwrap() {
        let bytes = crate::adopt::unhex(p.as_str().unwrap()).unwrap();
        out.push_str(&String::from_utf8_lossy(&bytes));
        out.push('\n');
    }
    out
}

fn pack(path: &str) -> J {
    serde_json::from_str(&std::fs::read_to_string(root().join(path)).unwrap()).unwrap()
}

/// A player's machine: the same packs, and nothing else.
fn screen(packs: &[J]) -> Kernel {
    let mut k = Kernel::new();
    done(
        &mut k,
        json!({"op":"load_stack","packs":packs}),
        "stack_loaded",
    );
    k
}

fn tarn_screen() -> Kernel {
    screen(&[pack("tests/fixtures/packs/tarn-observe.json")])
}

fn sol_screen() -> Kernel {
    screen(&[
        pack("packs/base-reference/pack.json"),
        pack("packs/base-physics/pack.json"),
        pack("packs/base-nav/pack.json"),
        pack("packs/../packages/shell/src/documents/kestrel.player-data.pack.json"),
    ])
}

fn take(k: &mut Kernel, copy: &J) -> J {
    done(k, json!({"op":"take_copy","copy":copy}), "copy_taken")
}

fn scene(k: &mut Kernel, who: &str, scope: &str) -> J {
    done(
        k,
        json!({"op":"scene","audience":who,"scope":scope,"at_s":i64::MAX}),
        "scene",
    )["scene"]
        .clone()
}

/// The first subject two scenes tell differently, for a failure to read by.
fn differ(a: &J, b: &J) -> Option<String> {
    let (x, y) = (
        a["subjects"].as_array().unwrap(),
        b["subjects"].as_array().unwrap(),
    );
    for (p, q) in x.iter().zip(y) {
        if p != q {
            return Some(format!("{p}\n is not \n{q}"));
        }
    }
    (x.len() != y.len()).then(|| format!("{} subjects, not {}", x.len(), y.len()))
}

const SECRETS: [&str; 12] = [
    "Sallow",
    "sallow",
    "Drowned Vault",
    "31337",
    "Quill",
    "quill",
    "a secret reason",
    "Night Courier",
    "Grey Tide",
    "sump",
    "writer_who",
    "Invented",
];

/// A campaign with a secret in every kind of record there is.
fn full_of_secrets() -> Kernel {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    let wreck = done(
        &mut k,
        json!({"op":"create","under":TARN,"name":"Wreck of the Sallow Hand","at_s":0,"known":"gm_only",
            "design":{"id":"wreck","kind":"wreck","label":"Wreck"}}),
        "created",
    )["address"]
        .as_str()
        .unwrap()
        .to_string();
    let actor = "u:kestrel/actor:quill";
    done(
        &mut k,
        json!({"op":"add_actor","id":"quill","name":"Quill the fence","kind":"npc","at_s":0}),
        "actor_added",
    );
    done(
        &mut k,
        json!({"op":"set_known","address":actor,"audience":"everyone","landmark":"gm_only","at_s":0}),
        "known_set",
    );
    let note = |a: &str, text: &str, to: J, links: J| json!({"op":"add_note","address":a,"text":text,"by":"gm","audience":to,"links":links,"at_s":5});
    for q in [
        note(TARN, "The Drowned Vault lies below", json!("gm"), json!([])),
        note(TARN, "Tarn has good markets", json!("everyone"), json!([])),
        note(
            TARN,
            "Only the Quill lot know",
            json!(["smugglers"]),
            json!([]),
        ),
        note(
            TARN,
            "A wreck was heard of",
            json!("everyone"),
            json!([wreck]),
        ),
    ] {
        done(&mut k, q, "note_added");
    }
    for q in [
        json!({"op":"set_light","parent":wreck,"id":"glim","name":"Sallow lamp","kind":"lamp","flux_lm":900.0,"beam_deg":180.0,
            "at":{"x_m":0.0,"y_m":0.0,"z_m":1.0},"audience":"everyone","writer":"writer_who","at_s":0}),
        json!({"op":"set_light","parent":TARN,"id":"beacon","name":"Tarn beacon","kind":"beacon","flux_lm":900.0,"beam_deg":180.0,
            "at":{"lat_deg":1.0,"lon_deg":2.0,"up_m":3.0},"audience":"everyone","writer":"writer_who","reason":"a secret reason","at_s":0}),
        json!({"op":"set_light","parent":TARN,"id":"dark","name":"Night Courier","kind":"lamp","flux_lm":900.0,"beam_deg":180.0,
            "at":{"lat_deg":1.0,"lon_deg":2.0,"up_m":3.0},"audience":"gm","writer":"writer_who","at_s":0}),
    ] {
        let r = send(&mut k, q);
        assert_ne!(r["type"], "error", "{r}");
    }
    let dig = |id: &str, name: &str, more: J| {
        let mut q = json!({"op":"set_groundwork","world":TARN,"id":id,"name":name,"writer":"writer_who","at_s":0,
            "shape":{"line":[[10.0,20.0]],"half_width_m":40.0,"side_m":10.0,"change":{"by_m":-12.0}}});
        q.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        q
    };
    for q in [
        dig("sump", "Sallow pit", json!({"made_for":wreck})),
        dig("quarry", "Tarn quarry", json!({"reason":"a secret reason"})),
        dig("sump-two", "Grey Tide cut", json!({"natural":"The Hollow"})),
    ] {
        done(&mut k, q, "groundwork_set");
    }
    for (id, name, to, aud) in [
        ("lane", "Tarn lane", "u:kestrel/sys:1", "everyone"),
        ("run", "Night Courier", "u:kestrel/sys:2", "gm"),
        ("hook", "Tarn hook", wreck.as_str(), "everyone"),
    ] {
        done(
            &mut k,
            json!({"op":"set_link","id":id,"a":"u:kestrel/sys:0","b":to,"name":name,"kind":"lane","audience":aud,
                "writer":"writer_who","reason":"a secret reason","at_s":0}),
            "link_set",
        );
    }
    k
}

#[test]
fn a_copy_holds_no_byte_of_what_its_audience_has_not_been_told() {
    let mut k = full_of_secrets();
    let gm = scene(&mut k, "gm", "u:kestrel").to_string();
    assert!(gm.contains("Sallow") && gm.contains("31337"), "{gm}");
    let r = made(&mut k, json!({"audience":"everyone","grounds":[TARN]}));
    let all = readable(&r["copy"]);
    for s in SECRETS {
        assert!(!all.contains(s), "{s}: {all}");
    }
    for told in [
        "Tarn beacon",
        "Tarn quarry",
        "Tarn lane",
        "The Hollow",
        "good markets",
        "heard of",
    ] {
        assert!(all.contains(told), "{told}: {all}");
    }
    // And what a screen reads from it is what the GM's machine would show.
    let mut p = tarn_screen();
    take(&mut p, &r["copy"]);
    let who = "everyone";
    assert_eq!(
        differ(
            &scene(&mut p, who, "u:kestrel"),
            &scene(&mut k, who, "u:kestrel")
        ),
        None
    );
    for q in [
        json!({"op":"links_in","audience":who}),
        json!({"op":"lights_in","audience":who}),
        json!({"op":"groundworks_on","world":TARN,"audience":who}),
        json!({"op":"disclosures","audience":who,"at_s":10}),
    ] {
        let (mut a, mut b) = (send(&mut p, q.clone()), send(&mut k, q));
        for v in [&mut a, &mut b] {
            bare(v);
        }
        assert_eq!(a, b);
    }
}

/// Without what a player's screen never reads and the copy leaves out: who
/// wrote a thing, why, and the event that did.
fn bare(v: &mut J) {
    match v {
        J::Array(a) => a.iter_mut().for_each(bare),
        J::Object(m) => {
            for k in ["writer", "reason", "event", "stream_hash", "source"] {
                m.remove(k);
            }
            m.values_mut().for_each(bare);
        }
        _ => {}
    }
}

/// A fact nobody has given a tier, and a record of a kind nobody has heard
/// of, stay with the GM: what is new is withheld until it is let through.
#[test]
fn a_new_kind_of_fact_or_record_is_kept_back() {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    let u = k.universe.as_mut().unwrap();
    for (ch, kind) in [
        (&mut u.chronicle, "suite.new.fact"),
        (&mut u.record, "record.new"),
    ] {
        let a: sse_core::Address = TARN.parse().unwrap();
        let body = sse_chronicle::EventBody {
            kind: kind.into(),
            subject: vec![a.clone()],
            occurred_at: sse_chronicle::UniverseTime::seconds(3),
            activated_at: sse_chronicle::UniverseTime::seconds(3),
            recognised_at: ch.next_stamp(),
            causes: vec![],
            payload: sse_chronicle::Payload {
                set: [(
                    a,
                    [(
                        "body.invented".to_string(),
                        sse_core::cbor::Value::Text("Invented".into()),
                    )]
                    .into(),
                )]
                .into(),
                unset: Default::default(),
                data: Some(sse_core::cbor::Value::Text("Invented too".into())),
            },
            evidence: sse_chronicle::Evidence::Authored,
            publisher: sse_chronicle::Publisher::new("gm", "Invented", "1"),
        };
        ch.append(sse_chronicle::Event::new(body).unwrap()).unwrap();
    }
    let r = made(&mut k, json!({"audience":"everyone","grounds":[TARN]}));
    let all = readable(&r["copy"]);
    assert!(
        !all.contains("nvented") && !all.contains("record.new"),
        "{all}"
    );
}

#[test]
fn a_change_is_only_what_changed_and_a_wrong_one_is_noticed() {
    let mut k = full_of_secrets();
    let mut p = tarn_screen();
    let ask = |since: &J| json!({"audience":"everyone","since":since});
    let first = made(&mut k, json!({"audience":"everyone"}));
    take(&mut p, &first["copy"]);
    // Something said to nobody changes nothing they hold, not even the head.
    done(
        &mut k,
        json!({"op":"add_note","address":TARN,"text":"unsaid","by":"gm","audience":"gm","at_s":9}),
        "note_added",
    );
    let same = made(&mut k, ask(&first["head"]));
    assert_eq!(same["head"], first["head"]);
    assert_eq!(same["copy"]["put"], json!([]));
    assert_eq!(same["copy"]["drop"], json!([]));
    // A thing shown, then a thing changed.
    let wreck = scene(&mut k, "gm", "u:kestrel")["subjects"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s.to_string().contains("Sallow Hand"))
        .unwrap()["address"]
        .clone();
    set(&mut k, json!({"address": wreck, "landmark": "known"}));
    let second = made(&mut k, ask(&first["head"]));
    let whole = made(&mut k, json!({"audience":"everyone"}));
    assert_eq!(whole["head"], second["head"]);
    let n = |v: &J| v["copy"]["put"].as_array().unwrap().len();
    assert!(n(&second) < n(&whole), "{} of {}", n(&second), n(&whole));
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":20,"edits":[{"address":TARN,"field":"name","value":"Tarn Anew"}]}),
        "authored",
    );
    let third = made(&mut k, ask(&second["head"]));
    // The third before the second: noticed, and nothing is lost.
    let r = send(&mut p, json!({"op":"take_copy","copy":third["copy"]}));
    assert_eq!(r["code"], "copy_behind", "{r}");
    // One damaged on the way.
    let mut bad = second["copy"].clone();
    bad["put"].as_array_mut().unwrap().pop();
    let r = send(&mut p, json!({"op":"take_copy","copy":bad}));
    assert_eq!(r["code"], "copy_differs", "{r}");
    take(&mut p, &second["copy"]);
    let r = send(&mut p, json!({"op":"take_copy","copy":second["copy"]}));
    assert_eq!(r["code"], "copy_behind", "sent twice: {r}");
    assert_eq!(take(&mut p, &third["copy"])["head"], third["head"]);
    let who = "everyone";
    assert_eq!(
        differ(
            &scene(&mut p, who, "u:kestrel"),
            &scene(&mut k, who, "u:kestrel")
        ),
        None
    );
    assert!(scene(&mut p, who, "u:kestrel")
        .to_string()
        .contains("Tarn Anew"));
}

/// News dated later than the campaign's own now has not reached them.
#[test]
fn a_reveal_still_to_come_is_not_in_the_copy() {
    let mut k = full_of_secrets();
    done(
        &mut k,
        json!({"op":"set_campaign_now","at_s":1000}),
        "campaign_now_is",
    );
    set(&mut k, json!({"address": TARN, "landmark": "gm_only"}));
    set(
        &mut k,
        json!({"address": TARN, "landmark": "known", "at_s": 1000, "from_s": 2000}),
    );
    let r = made(&mut k, json!({"audience":"everyone"}));
    assert!(!readable(&r["copy"]).contains("Tarn beacon"));
    done(
        &mut k,
        json!({"op":"set_campaign_now","at_s":2500}),
        "campaign_now_is",
    );
    let r = made(&mut k, json!({"audience":"everyone"}));
    assert!(readable(&r["copy"]).contains("Tarn beacon"));
}

/// Whether a copy's bytes hold this number as it is written in them.
fn holds(copy: &J, x: i64) -> bool {
    let n = sse_core::cbor::to_canonical(&x).unwrap();
    (copy["copy"]["put"].as_array().unwrap().iter()).any(|p| {
        let b = crate::adopt::unhex(p.as_str().unwrap()).unwrap();
        b.windows(n.len()).any(|w| w == n)
    })
}

/// SV5: a value told instead of the true one is the only one in the copy, at
/// every date, with nothing to say that it is a cover, what it waits for or
/// when the truth last changed. The star's cover is one it has no true value
/// for: how it looks from other systems.
#[test]
fn a_cover_goes_in_the_true_value_s_place_and_nothing_tells_it_is_one() {
    let mut k = full_of_secrets();
    let star = "u:kestrel/sys:0/star:0";
    let den = done(
        &mut k,
        json!({"op":"create","under":TARN,"name":"Den of the Pale Choir","at_s":0,"known":"gm_only",
            "design":{"id":"den","kind":"base","label":"Den"}}),
        "created",
    )["address"]
        .clone();
    let edit = |k: &mut Kernel, at: i64, a: &str, f: &str, v: J| {
        let r = done(
            k,
            json!({"op":"set_authored_batch","occurred_at_s":at,"edits":[{"address":a,"field":f,"value":v}]}),
            "authored",
        );
        assert_ne!(r["type"], "error", "{r}");
    };
    edit(&mut k, 0, star, "name", json!("Kes"));
    let people = "settlements.population";
    edit(&mut k, 777_123, TARN, people, json!(424_242));
    set(&mut k, json!({"address": star, "landmark": "known"}));
    let look = json!({"luminosity_w": 1.25e24, "temperature_k": 3111});
    for (a, f, v) in [
        (TARN, people, json!(40)),
        (TARN, "name", json!("Dull Rock")),
        (star, crate::afar::SAID, look.clone()),
    ] {
        set(
            &mut k,
            json!({"address": a, "field": f, "landmark": null, "told": {"value": v, "until": den}}),
        );
    }
    let r = made(&mut k, json!({"audience":"everyone","grounds":[TARN]}));
    let all = readable(&r["copy"]);
    // The numbers are kept as they are written, not as text: look for both.
    for s in ["31337", "424242", "777123", "Pale Choir", "told.", "until"] {
        assert!(!all.contains(s), "{s}: {all}");
    }
    assert!([31_337, 424_242, 777_123].iter().all(|x| !holds(&r, *x)));
    let mut p = tarn_screen();
    take(&mut p, &r["copy"]);
    let who = "everyone";
    let (a, b) = (
        scene(&mut p, who, "u:kestrel"),
        scene(&mut k, who, "u:kestrel"),
    );
    assert_eq!(differ(&a, &b), None);
    let fact = |s: &J, a: &str, f: &str| -> J {
        let of = s["subjects"].as_array().unwrap();
        let of = of.iter().find(|x| x["address"] == a);
        let of = of.unwrap_or_else(|| panic!("no {a} in {s}"))["facts"].as_array();
        let of = of.unwrap().iter().find(|x| x["field"] == f);
        of.unwrap_or_else(|| panic!("no {f} on {a} in {s}"))["value"].clone()
    };
    assert_eq!(fact(&a, TARN, people), 40);
    assert_eq!(fact(&a, star, crate::afar::SAID), look);
    // Told of the den, they have the truth and no word of the cover.
    set(&mut k, json!({"address": den, "landmark": "known"}));
    let r = made(&mut k, json!({"audience":"everyone"}));
    let mut p = tarn_screen();
    take(&mut p, &r["copy"]);
    let a = scene(&mut p, who, "u:kestrel");
    assert_eq!(fact(&a, TARN, people), 424_242);
    assert!(holds(&r, 424_242) && holds(&r, 777_123), "the search finds");
    assert!(!readable(&r["copy"]).contains("seen_from_afar"));
}

/// A cult's den renamed before anyone hears of it, at a later date than it
/// was placed: the name it had is still in the GM's history of it.
#[test]
fn what_a_thing_was_called_before_is_not_in_the_copy() {
    let mut k = full_of_secrets();
    let den = done(
        &mut k,
        json!({"op":"create","under":TARN,"name":"Den of the Pale Choir","at_s":0,"known":"gm_only",
            "design":{"id":"den","kind":"base","label":"Den"}}),
        "created",
    )["address"]
        .as_str()
        .unwrap()
        .to_string();
    let s = scene(&mut k, "gm", TARN);
    let of = s["subjects"].as_array().unwrap();
    let of = of.iter().find(|x| x["address"] == den.as_str()).unwrap();
    let field = of["facts"].as_array().unwrap().iter();
    let field = field
        .filter_map(|f| f["field"].as_str())
        .find(|f| f.starts_with("name"))
        .unwrap()
        .to_string();
    let r = send(
        &mut k,
        json!({"op":"set_authored","edit":{"address":den,"field":field,"value":"Weather Hut","occurred_at_s":500}}),
    );
    assert_ne!(r["type"], "error", "{r}");
    set(&mut k, json!({"address": den, "landmark": "known"}));
    let copy = made(&mut k, json!({"audience":"everyone"}))["copy"].clone();
    let read = readable(&copy);
    assert!(read.contains("Weather Hut"));
    assert!(!read.contains("Pale Choir"));
    let mut p = tarn_screen();
    take(&mut p, &copy);
    let (a, b) = (
        scene(&mut k, "everyone", TARN),
        scene(&mut p, "everyone", TARN),
    );
    assert_eq!(differ(&a, &b), None);
}

/// The Solar System with a ferry docked at a station only the spies know of.
#[test]
fn ships_and_orbits_on_a_copy_are_those_the_gm_tells() {
    let (mut k, earth) = table();
    let mars = world(&mut k, "Mars");
    knows(&mut k, CREW, &mars, "gm_only");
    let t = crate::clock::present_s();
    for who in [CREW, SPIES] {
        let r = made(&mut k, json!({"audience":who,"grounds":[earth]}));
        let mut p = sol_screen();
        take(&mut p, &r["copy"]);
        assert_eq!(
            differ(&scene(&mut p, who, SOL), &scene(&mut k, who, SOL)),
            None
        );
        for at in [t + 50, t + 500] {
            for q in [
                json!({"op":"orbits_at","system":SOL,"audience":who,"at_s":[at]}),
                json!({"op":"ships_at","system":SOL,"audience":who,"at_s":at}),
            ] {
                let (a, b) = (send(&mut p, q.clone()), send(&mut k, q));
                assert!(close(&a, &b), "{who} {at}\n{a}\n is not \n{b}");
            }
        }
        if who == CREW {
            let all = readable(&r["copy"]);
            for s in ["Lurking", "lurk", "Mars", &mars, LURK, "mounted", "berth"] {
                assert!(!all.contains(s), "{s}");
            }
            assert!(all.contains(FERRY));
        }
    }
}

/// A ship under way to a world only the GM knows of flies the same course on
/// the crew's copy, and nothing there says where it is bound.
#[test]
fn a_course_to_a_secret_world_is_told_without_its_end() {
    let (mut k, _) = table();
    let mars = world(&mut k, "Mars");
    knows(&mut k, CREW, &mars, "gm_only");
    const TUG: &str = "u:home/sys:sol/ship:tug";
    let t = crate::clock::present_s();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t,"edits":[
            {"address":TUG,"field":"name","value":"Tug"},
            {"address":TUG,"field":"construct.mass","value":1.1e5}]}),
        "authored",
    );
    knows(&mut k, CREW, TUG, "known");
    done(
        &mut k,
        json!({"op":"log_flight","construct":TUG,"at_s":t,"piece":{"from_s":t,"to_s":t+900_000,"mark":"authored",
            "state":{"kind":"course","course":{"kind":"two_burns","from_m":[1.5e11,0.0,0.0],"v_m_s":[0.0,29800.0,0.0],
                "first_m_s2":[0.0,9.8,0.0],"second_m_s2":[0.0,-9.8,0.0],"burn_s":6000.0,"to":mars}}}}),
        "flight_logged",
    );
    let r = made(&mut k, json!({"audience":CREW}));
    let all = readable(&r["copy"]);
    assert!(!all.contains(&mars) && !all.contains("Mars"), "{all}");
    assert!(all.contains("two_burns"), "{all}");
    let mut p = sol_screen();
    take(&mut p, &r["copy"]);
    let tug = |k: &mut Kernel, who: &str, at: i64| {
        let q = json!({"op":"ships_at","system":SOL,"audience":who,"at_s":at});
        let r = done(k, q, "ships_are");
        let s = r["ships"].as_array().unwrap().iter();
        s.clone()
            .find(|s| s["construct"] == TUG)
            .unwrap_or_else(|| panic!("no tug: {r}"))
            .clone()
    };
    for at in [t + 3000, t + 400_000] {
        let (a, b) = (tug(&mut p, CREW, at), tug(&mut k, "gm", at));
        assert!(close(&a["r_m"], &b["r_m"]), "{at}: {a}\n is not \n{b}");
        assert_eq!(a["burn"].is_object(), at < t + 6000, "{a}");
        assert!(close(&a["burn"], &b["burn"]), "{at}: {a}\n is not \n{b}");
    }
}

/// A world known of but never scanned has no orbit a screen could fly to: a
/// ship bound for it is still said to be bound for it by name.
#[test]
fn a_course_to_a_world_not_yet_measured_is_told_by_its_name() {
    let (mut k, _) = table();
    let mars = world(&mut k, "Mars");
    const TUG: &str = "u:home/sys:sol/ship:tug";
    let t = crate::clock::present_s();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t,"edits":[
            {"address":TUG,"field":"name","value":"Tug"},
            {"address":TUG,"field":"construct.mass","value":1.1e5}]}),
        "authored",
    );
    knows(&mut k, CREW, TUG, "known");
    done(
        &mut k,
        json!({"op":"log_flight","construct":TUG,"at_s":t,"piece":{"from_s":t,"to_s":t+900_000,"mark":"authored",
            "state":{"kind":"course","course":{"kind":"two_burns","from_m":[1.5e11,0.0,0.0],"v_m_s":[0.0,29800.0,0.0],
                "first_m_s2":[0.0,9.8,0.0],"second_m_s2":[0.0,-9.8,0.0],"burn_s":6000.0,"to":mars}}}}),
        "flight_logged",
    );
    let r = made(&mut k, json!({"audience":CREW}));
    let mut p = sol_screen();
    take(&mut p, &r["copy"]);
    let q = json!({"op":"ships_at","system":SOL,"audience":CREW,"at_s":t + 3000});
    let words = |k: &mut Kernel| {
        let r = done(k, q.clone(), "ships_are");
        let mut s = r["ships"].as_array().unwrap().iter();
        s.find(|s| s["construct"] == TUG).unwrap()["words"].clone()
    };
    assert_eq!(words(&mut p), "under thrust on its way to Mars");
    assert_eq!(words(&mut p), words(&mut k));
}

/// A whole voyage to a world they know of but were never told the orbit of,
/// and to one they know nothing of: their own machine has the ship where the
/// GM's has it all the way there, and says where it is bound only if they know.
#[test]
fn a_voyage_to_a_world_with_no_orbit_told_is_followed_to_its_end() {
    let (mut k, earth) = table();
    let mars = world(&mut k, "Mars");
    const TUG: &str = "u:home/sys:sol/ship:tug";
    let t = crate::clock::present_s();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":t,"edits":[
            {"address":TUG,"field":"name","value":"Tug"},
            {"address":TUG,"field":"construct.mass","value":1.1e5}]}),
        "authored",
    );
    crate::ships_told_tests::orbit(&mut k, TUG, &earth, t);
    knows(&mut k, CREW, TUG, "known");
    let r = done(
        &mut k,
        json!({"op":"fly","construct":TUG,"ship":"nuclear-thermal","from":earth,"stops":[{"to":mars}],
            "depart_s":t + 86_400,"at_s":t,"system":SOL}),
        "flown",
    );
    let end = r["holds"][0]["arrive_s"].as_i64().unwrap();
    for (step, named) in [("heard of", true), ("gm_only", false)] {
        if !named {
            knows(&mut k, CREW, &mars, step);
        }
        let r = made(&mut k, json!({"audience":CREW}));
        assert_eq!(readable(&r["copy"]).contains(&mars), named);
        let mut p = sol_screen();
        take(&mut p, &r["copy"]);
        let mut tug = |gm: bool, at: i64| {
            let (k, who) = if gm { (&mut k, "gm") } else { (&mut p, CREW) };
            let q = json!({"op":"ships_at","system":SOL,"audience":who,"at_s":at});
            let r = done(k, q, "ships_are");
            let mut s = r["ships"].as_array().unwrap().iter();
            s.find(|s| s["construct"] == TUG).expect("a tug").clone()
        };
        for i in 1..=20 {
            let at = t + 86_400 + (end - t - 86_400) * i / 20 - 60;
            let (a, b) = (tug(false, at), tug(true, at));
            let off = (0..3)
                .map(|j| {
                    (a["r_m"][j].as_f64().unwrap_or(f64::NAN) - b["r_m"][j].as_f64().unwrap()).abs()
                })
                .fold(0.0, f64::max);
            assert!(off < 5.0e8, "{step} {i}: {off} m off: {a} is not {b}");
            assert_eq!(
                a["words"].as_str().unwrap().contains("Mars"),
                named && b["words"].as_str().unwrap().contains("Mars"),
                "{a}"
            );
        }
        // Its path is drawn all the way there too, and the figures name where it is bound only if they know.
        let q =
            json!({"op":"flight_track","construct":TUG,"at_s":t + 86_500,"points":20,"system":SOL});
        let r = send(&mut p, q);
        let ends = r["track"]["runs"].as_array().unwrap().last().unwrap();
        assert_eq!(ends["to_s"].as_i64(), Some(end), "{step}: {ends}");
        assert_eq!(ends["points"].as_array().unwrap().len(), 20, "{step}");
        let q = json!({"op":"flight_figures","construct":TUG,"at_s":t + 86_500,"system":SOL});
        let r = send(&mut p, q);
        let bound = r["figures"]["target"]["name"].as_str();
        assert_eq!(bound, named.then_some("Mars"), "{step}: {r}");
    }
}

/// What a chain of the campaign's own sets: told as the plain value it is,
/// on a screen that has no chain; and when it is kept from them, nothing at
/// all, whatever ground is open.
#[test]
fn what_the_campaign_s_own_chain_sets_is_told_as_a_value_or_not_at_all() {
    use crate::world_chains_tests::{chain, set as draft};
    let (mut k, earth) = table();
    let packs = [
        pack("packs/base-reference/pack.json"),
        pack("packs/base-physics/pack.json"),
        pack("packs/base-nav/pack.json"),
        pack("packages/shell/src/documents/kestrel.player-data.pack.json"),
    ];
    let o2 = "atmosphere.composition.o2";
    let when = json!({"if": "range", "field": "body.mass", "above": 5e24, "below": 7e24});
    let mine = chain("thicken", "(1 + x) / 2", [0.3, 0.65], o2, o2, when);
    let tried = done(
        &mut k,
        json!({"op":"try_changes","draft":draft(mine)}),
        "changes_tried",
    );
    assert_eq!(tried["ok"], true, "{tried}");
    let mut with = packs.to_vec();
    with.push(tried["pack"].clone());
    done(
        &mut k,
        json!({"op":"load_stack","packs":with}),
        "stack_loaded",
    );
    let o2_of = |k: &mut Kernel, who: &str| {
        scene(k, who, SOL)["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|s| s["address"] == earth.as_str())
            .unwrap()["facts"]
            .as_array()
            .unwrap()
            .iter()
            .find(|f| f["field"] == o2)
            .cloned()
    };
    let ask = json!({"audience":CREW,"grounds":[earth]});
    let r = made(&mut k, ask.clone());
    let all = readable(&r["copy"]);
    assert!(!all.contains("local.") && !all.contains("thicken"), "{all}");
    let mut p = sol_screen();
    take(&mut p, &r["copy"]);
    let (is, gm) = (o2_of(&mut p, CREW).unwrap(), o2_of(&mut k, "gm").unwrap());
    assert!(is["value"].as_f64().unwrap() > 0.5, "{is}");
    assert_eq!(is["value"], gm["value"]);
    // Kept from them: no value, no sign that there is one.
    set(
        &mut k,
        json!({"address":earth,"audience":CREW,"field":o2,"landmark":"gm_only","at_s":crate::clock::present_s()}),
    );
    assert_eq!(o2_of(&mut k, CREW).map(|f| f["value"].clone()), None);
    let r = made(&mut k, ask);
    let secret = gm["value"].as_f64().unwrap().to_be_bytes();
    for p in r["copy"]["put"].as_array().unwrap() {
        let bytes = crate::adopt::unhex(p.as_str().unwrap()).unwrap();
        assert!(!bytes.windows(8).any(|w| w == secret), "{p}");
    }
}

/// A world's face is drawn for those who know all it shows, and for nobody
/// else: one fact of it kept from them shuts it.
#[test]
fn a_face_is_open_only_to_those_who_know_all_it_shows() {
    let (mut k, _) = table();
    let moon = world(&mut k, "Moon");
    knows(&mut k, CREW, &moon, "known");
    let open = |k: &mut Kernel| {
        let r = made(k, json!({"audience":CREW}));
        let faces = take(&mut sol_screen(), &r["copy"])["faces"].clone();
        faces.as_array().unwrap().contains(&json!(moon))
    };
    assert!(open(&mut k));
    let facts = scene(&mut k, CREW, SOL)["subjects"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["address"] == moon.as_str())
        .unwrap()["facts"]
        .clone();
    let field = facts
        .as_array()
        .unwrap()
        .iter()
        .filter_map(|f| f["field"].as_str())
        .find(|f| f.starts_with("surface.") || f.starts_with("planet."))
        .unwrap_or_else(|| panic!("{facts}"));
    set(
        &mut k,
        json!({"address":moon,"audience":CREW,"field":field,"landmark":"gm_only","at_s":crate::clock::present_s()}),
    );
    assert!(!open(&mut k), "{field}");
}

/// Of what the campaign says of itself, players have its date and calendars.
/// A tag the GM made up goes with the first thing it is told of.
#[test]
fn only_the_campaign_s_date_and_the_tags_they_are_told_of_go() {
    let mut k = full_of_secrets();
    let u = k.universe.as_mut().unwrap();
    let root = u.root.clone();
    for f in ["campaign.now", "campaign.plot"] {
        let e = crate::clock::timeless_set(
            &u.chronicle,
            &root,
            [(f.to_string(), sse_core::cbor::Value::Int(424_242))].into(),
            sse_chronicle::Evidence::Authored,
            vec![],
            sse_chronicle::kinds::AUTHORED_SET,
            sse_chronicle::Publisher::new("gm", "test", "1"),
        )
        .unwrap();
        u.chronicle.append(e).unwrap();
    }
    for t in ["port", "traitors-den"] {
        crate::declare_campaign_tag(k.universe.as_mut().unwrap(), t).unwrap();
    }
    let r = made(&mut k, json!({"audience":"everyone"}));
    let all = readable(&r["copy"]);
    assert!(all.contains("campaign.now"), "{all}");
    assert!(
        !all.contains("campaign.plot") && !all.contains("traitors"),
        "{all}"
    );
}

/// TG10b: a tag told to one role is in that role's copy, and no other copy has
/// a word of it, or of its being kept back.
#[test]
fn a_tag_told_to_one_role_is_in_no_other_copy() {
    let mut k = kernel();
    for who in ["navigator", "gunner"] {
        set(
            &mut k,
            json!({"address": TARN, "audience": who, "landmark": "known"}),
        );
    }
    done(
        &mut k,
        json!({"op": "set_authored", "edit": {"address": TARN, "field": "tag.owner.quisling",
            "value": true, "occurred_at_s": 0}}),
        "authored",
    );
    for (who, to) in [("navigator", "known"), ("gunner", "gm_only")] {
        set(
            &mut k,
            json!({"address": TARN, "audience": who, "field": "tag.owner.quisling",
                "landmark": to}),
        );
    }
    let mut has = |who: &str| {
        let r = made(&mut k, json!({"audience": who}));
        readable(&r["copy"]).contains("quisling")
    };
    assert!(has("navigator"));
    assert!(!has("gunner") && !has("everyone"));
}

/// CN2: a screen that plays two roles sees what either of them does and not a
/// word more, on the GM's machine and on its own; each role's own knowledge is
/// as it was, and a reveal names one role, never both as one.
#[test]
fn a_screen_playing_two_roles_knows_what_either_knows_and_no_more() {
    let mut k = kernel();
    set(
        &mut k,
        json!({"address": TARN, "audience": "gunner", "landmark": "known"}),
    );
    let wreck = |k: &mut Kernel, name: &str| {
        done(
            k,
            json!({"op":"create","under":TARN,"name":name,"at_s":0,"known":"gm_only",
                "design":{"id":"wreck","kind":"wreck","label":"Wreck"}}),
            "created",
        )["address"]
            .clone()
    };
    let (a, b) = (wreck(&mut k, "Grey Tide"), wreck(&mut k, "Night Courier"));
    wreck(&mut k, "Sallow Hand");
    for (at, who) in [(&a, "navigator"), (&b, "gunner")] {
        set(
            &mut k,
            json!({"address": at, "audience": who, "landmark": "known"}),
        );
    }
    for q in [
        json!({"op":"add_note","address":TARN,"text":"For the navigator","by":"gm","audience":["navigator"],"at_s":5}),
        json!({"op":"set_link","id":"lane","a":TARN,"b":a,"kind":"lane","name":"Grey lane","audience":["navigator"],"at_s":0}),
    ] {
        let r = send(&mut k, q.clone());
        assert_ne!(r["type"], "error", "{q}: {r}");
    }
    let both = "gunner+navigator";
    let (g, n, all) = (
        scene(&mut k, "gunner", "u:kestrel"),
        scene(&mut k, "navigator", "u:kestrel"),
        scene(&mut k, both, "u:kestrel"),
    );
    let of = |s: &J, a: &J| {
        s["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == *a)
            .cloned()
    };
    let list = |x: &Option<J>, f: &str| {
        x.as_ref()
            .and_then(|x| x[f].as_array().cloned())
            .unwrap_or_default()
    };
    let mut seen = 0;
    for s in all["subjects"].as_array().unwrap() {
        let parts = [of(&g, &s["address"]), of(&n, &s["address"])];
        assert!(parts.iter().any(Option::is_some), "neither knows {s}");
        for what in ["facts", "tags", "notes"] {
            for x in list(&Some(s.clone()), what) {
                let told = parts.iter().any(|p| list(p, what).contains(&x));
                assert!(told, "neither was told {x}");
            }
            // And nothing either was told of is lost, but for the fuller telling.
            for x in parts.iter().flat_map(|p| list(p, what)) {
                let same = |y: &J| *y == x || (what == "facts" && y["field"] == x["field"]);
                assert!(list(&Some(s.clone()), what).iter().any(same), "{x} is lost");
            }
        }
        seen += 1;
    }
    for s in [&g, &n] {
        for x in s["subjects"].as_array().unwrap() {
            assert!(of(&all, &x["address"]).is_some(), "{x} is lost");
        }
    }
    assert!(seen > 2 && of(&all, &a).is_some() && of(&all, &b).is_some());
    assert!(of(&g, &a).is_none() && of(&n, &b).is_none());
    // Where one knows Tarn and the other has heard of it, its values are told.
    assert_eq!(
        of(&all, &json!(TARN)).unwrap()["view"],
        of(&g, &json!(TARN)).unwrap()["view"]
    );

    let copy = made(&mut k, json!({"audience": both}))["copy"].clone();
    let words = readable(&copy);
    for (w, there) in [
        ("Grey Tide", true),
        ("Night Courier", true),
        ("For the navigator", true),
        ("Grey lane", true),
        ("Sallow", false),
    ] {
        assert_eq!(words.contains(w), there, "{w}");
    }
    let mut p = tarn_screen();
    take(&mut p, &copy);
    let theirs = scene(&mut p, both, "u:kestrel");
    assert_eq!(
        theirs["subjects"],
        all["subjects"],
        "{:?}",
        differ(&all, &theirs)
    );
    let r = send(
        &mut k,
        json!({"op":"set_known","address":TARN,"audience":both,"landmark":"known","at_s":0}),
    );
    assert_eq!(r["code"], "bad_audience", "{r}");
}

/// TG16: a tag a role knows comes wearing what it carries, its group's where
/// it has none of its own, and with no word of the group. What a tag they do
/// not know carries is in no copy, its picture's name neither.
#[test]
fn a_tag_goes_with_what_it_carries_and_only_to_those_who_know_it() {
    let mut k = kernel();
    set(&mut k, json!({"address": TARN, "landmark": "known"}));
    for (id, image) in [("earth", "asset:earthflag"), ("moles", "asset:moleflag")] {
        done(
            &mut k,
            json!({"op": "edit_tag", "id": id, "label": id, "carries": {"image": image},
                "group": "schemers", "group_label": "Schemers"}),
            "tag_edited",
        );
        done(
            &mut k,
            json!({"op": "set_authored", "edit": {"address": TARN, "field": format!("tag.{id}"),
                "value": true, "occurred_at_s": 0}}),
            "authored",
        );
    }
    let all = |r: &J| readable(&r["copy"]);
    let r = made(&mut k, json!({"audience": "everyone"}));
    assert!(r.get("images").is_none(), "{r}");
    for word in ["earth", "moles", "flag", "chemers"] {
        assert!(!all(&r).contains(word), "{word}");
    }
    set(
        &mut k,
        json!({"address": TARN, "field": "tag.earth", "landmark": "known"}),
    );
    done(
        &mut k,
        json!({"op": "edit_tag_group", "id": "schemers", "colour": "#abcdef",
            "carries": {"style": "glass towers", "image": "asset:groupflag"}}),
        "tag_group_edited",
    );
    let r = made(&mut k, json!({"audience": "everyone"}));
    assert_eq!(
        r["images"],
        json!(["asset:earthflag"]),
        "its own, not its group's"
    );
    for (word, goes) in [
        ("earthflag", true),
        ("#abcdef", true),
        ("glass towers", true),
        ("moles", false),
        ("moleflag", false),
        ("groupflag", false),
        ("chemers", false),
    ] {
        assert_eq!(all(&r).contains(word), goes, "{word}");
    }
    let mut p = tarn_screen();
    take(&mut p, &r["copy"]);
    let t = done(
        &mut p,
        json!({"op": "campaign_tags"}),
        "campaign_tags_listed",
    );
    let d = &t["pack"]["tags"]["tags"][0];
    assert_eq!(
        (&d["id"], &d["colour"], &d["carries"]["image"]),
        (
            &json!("earth"),
            &json!("#abcdef"),
            &json!("asset:earthflag")
        ),
        "{t}"
    );
}

/// What the GM says grows on a world is seen by those standing on it, and is
/// no word of theirs before. Anything else they set there stays as it was.
#[test]
fn what_the_gm_grows_on_a_world_is_seen_by_those_on_it() {
    let (mut k, earth) = table();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":crate::clock::present_s(),"edits":[
            {"address":earth,"field":"life.plants.growth","value":"jungle"},
            {"address":earth,"field":"body.albedo","value":0.123456}]}),
        "authored",
    );
    let secret = 0.123_456_f64.to_be_bytes();
    for (grounds, seen) in [(json!([]), false), (json!([earth]), true)] {
        let r = made(&mut k, json!({"audience":CREW,"grounds":grounds}));
        assert_eq!(readable(&r["copy"]).contains("jungle"), seen, "{grounds}");
        for p in r["copy"]["put"].as_array().unwrap() {
            let bytes = crate::adopt::unhex(p.as_str().unwrap()).unwrap();
            assert!(!bytes.windows(8).any(|w| w == secret), "{p}");
        }
    }
}

/// With no data views nothing can be told: the copy is empty, and opens.
#[test]
fn a_campaign_with_no_data_views_tells_players_nothing() {
    let packs = [pack("packs/base-physics/pack.json")];
    let mut k = screen(&packs);
    done(
        &mut k,
        json!({"op":"open_universe","id":"home","seed":"home"}),
        "universe_opened",
    );
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":0,"edits":[{"address":SOL,"field":"name","value":"Quiet"}]}),
        "authored",
    );
    let r = made(&mut k, json!({"audience":"everyone"}));
    assert_eq!(r["parts"], 0, "{r}");
    take(&mut screen(&packs), &r["copy"]);
}

/// The Solar System as the start sheet enters it, with every world's ground
/// open: what one copy costs. Printed, never held to a figure.
#[test]
#[ignore = "a timing, run by hand in release"]
#[allow(clippy::disallowed_methods)] // a timing on this machine, not a kernel
fn the_copy_timed() {
    let (mut k, _) = table();
    let worlds: Vec<String> = scene(&mut k, "gm", SOL)["subjects"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| s["address"].as_str().unwrap().to_string())
        .collect();
    knows(&mut k, CREW, SOL, "known");
    // And a sector of its own round it: 1,500 systems of four worlds.
    if std::env::var("SSE_COPY_SECTOR").is_ok() {
        for i in 0..1500 {
            let mut edits = vec![];
            for w in 0..4 {
                let a = format!("u:home/sys:s{i}/body:{w}");
                for (f, v) in [
                    ("name", json!(format!("World {i} {w}"))),
                    ("body.kind", json!("planet")),
                    ("body.mass", json!(5.0e24)),
                    ("body.radius", json!(6.0e6)),
                    ("planet.surface_temperature", json!(280.0)),
                    ("atmosphere.surface_pressure", json!(1.0e5)),
                    ("interior.core_mass_fraction", json!(0.3)),
                    ("settlements.population", json!(1000 + i)),
                ] {
                    edits.push(json!({"address":a,"field":f,"value":v}));
                }
            }
            done(
                &mut k,
                json!({"op":"set_authored_batch","occurred_at_s":0,"edits":edits}),
                "authored",
            );
        }
    }
    for grounds in [&worlds[..0], &worlds[..]] {
        for _ in 0..3 {
            let before = std::time::Instant::now();
            let r = made(&mut k, json!({"audience":CREW,"grounds":grounds}));
            let made_in = before.elapsed();
            let since = std::time::Instant::now();
            made(
                &mut k,
                json!({"audience":CREW,"grounds":grounds,"since":r["head"]}),
            );
            let again = since.elapsed();
            let mut p = sol_screen();
            let before = std::time::Instant::now();
            take(&mut p, &r["copy"]);
            println!(
                "{} things, {} grounds: {} parts, {} bytes, made {made_in:?}, change {again:?}, taken {:?}",
                worlds.len(), grounds.len(), r["parts"], r["copy"].to_string().len(), before.elapsed()
            );
        }
    }
}

/// The same answer, its numbers to one part in a hundred thousand: a place
/// worked out again from an orbit is not the same to the last digit.
fn close(a: &J, b: &J) -> bool {
    match (a, b) {
        (J::Number(x), J::Number(y)) => {
            let (x, y) = (x.as_f64().unwrap(), y.as_f64().unwrap());
            (x - y).abs() <= 1e-5 * x.abs().max(y.abs()).max(1e-3)
        }
        (J::Array(x), J::Array(y)) => {
            x.len() == y.len() && x.iter().zip(y).all(|(p, q)| close(p, q))
        }
        (J::Object(x), J::Object(y)) => {
            x.len() == y.len() && x.iter().all(|(k, v)| y.get(k).is_some_and(|w| close(v, w)))
        }
        _ => a == b,
    }
}

/// The ground a player's machine lays has the GM's heights, coasts, lakes and
/// colours to the last sample. Which rock lies there may differ in places:
/// meteors come off the system's other worlds, and a table that has not been
/// told one of them works its meteors out without it.
#[test]
fn coasts_and_colours_are_the_same_on_a_players_machine() {
    let (mut k, earth) = table();
    knows(&mut k, CREW, &earth, "known");
    let r = made(&mut k, json!({"audience":CREW,"grounds":[earth]}));
    let mut p = sol_screen();
    take(&mut p, &r["copy"]);
    let tiles: Vec<J> = (0..6)
        .flat_map(|f| [(0, 0, 0), (2, 1, 2), (3, 6, 4), (6, 40, 33)].map(|(l, x, y)| (f, l, x, y)))
        .map(|(f, l, x, y)| json!({"body":earth,"face":f,"level":l,"x":x,"y":y}))
        .collect();
    let q =
        json!({"op":"resolved_system","system":SOL,"tiles_only":true,"tiles":tiles,"packed":true});
    let laid = |k: &mut Kernel| done(k, q.clone(), "system_resolved")["tiles"].clone();
    let (gm, theirs) = (laid(&mut k), laid(&mut p));
    let gm = gm.as_array().unwrap();
    assert_eq!(gm.len(), 24);
    for (a, b) in gm.iter().zip(theirs.as_array().unwrap()) {
        assert!(a["packed"]["elevation_dm"].is_string() || a["packed"]["elevation_dm"].is_object());
        for f in [
            "elevation_dm",
            "lake_dm",
            "cover",
            "slope_ddeg",
            "colour",
            "albedo",
        ] {
            assert!(a["packed"][f] == b["packed"][f], "{f} of {}", a["key"]);
        }
    }
}

/// Where a known system stands among the stars goes with it, so a player's
/// sky is the GM's; what is kept back of its star, and that it replaced the
/// one drawn there, do not.
#[test]
fn a_known_system_has_its_place_among_the_stars() {
    const SYS: &str = "u:push/sys:@sn-sol";
    let views = pack("packages/shell/src/documents/kestrel.player-data.pack.json");
    let packs = [pack("packs/base-time/pack.json"), views];
    let mut k = screen(&packs);
    for q in [
        json!({"op":"open_universe","id":"push","seed":"push"}),
        json!({"op":"adopt","import_v3":std::fs::read_to_string(root().join("tests/fixtures/v3/synthetic-sol.json")).unwrap()}),
    ] {
        let r = send(&mut k, q);
        assert_ne!(r["type"], "error", "{r}");
    }
    let tell = |k: &mut Kernel, a: &str, more: J| {
        let mut q = json!({"op":"set_known","audience":"everyone","address":a,"at_s":0});
        q.as_object_mut()
            .unwrap()
            .extend(more.as_object().unwrap().clone());
        done(k, q, "known_set");
    };
    let sun = format!("{SYS}/star:@sun");
    let theirs = |k: &mut Kernel| {
        let r = made(k, json!({"audience":"everyone"}));
        let mut p = screen(&packs);
        take(&mut p, &r["copy"]);
        (p, readable(&r["copy"]))
    };
    let near = |k: &mut Kernel| send(k, json!({"op":"local_stars","centre":SYS,"radius_pc":3.0}));
    let here = |r: &J| {
        let all = r["local"]["stars"]
            .as_array()
            .unwrap_or_else(|| panic!("{r}"));
        all.iter().find(|s| s["centre"] == true).unwrap().clone()
    };
    // Heard of at long range, its place is for the sky alone: their card for it says no more than the GM's view of them does.
    tell(&mut k, SYS, json!({"landmark":"heard_of"}));
    let (mut p, all) = theirs(&mut k);
    assert!(all.contains("star_slot"), "{all}");
    let (x, y) = (
        scene(&mut p, "everyone", SYS),
        scene(&mut k, "everyone", SYS),
    );
    assert_eq!(differ(&x, &y), None);
    // Not a word of a system they do not know.
    tell(&mut k, SYS, json!({"landmark":"gm_only"}));
    let (mut p, all) = theirs(&mut k);
    assert_eq!(near(&mut p)["type"], "error");
    assert!(!all.contains("slot"), "{all}");
    for a in [SYS, sun.as_str()] {
        tell(&mut k, a, json!({"landmark":"known"}));
    }
    let (mut p, all) = theirs(&mut k);
    let (a, b) = (near(&mut p), near(&mut k));
    assert_eq!(here(&a), here(&b));
    let n = |r: &J| r["local"]["stars"].as_array().unwrap().len();
    assert_eq!(n(&a), n(&b));
    for s in [
        "star.drawn",
        "authored_over",
        "star_slot_by",
        "star_slot_fits",
        "impossible",
    ] {
        assert!(!all.contains(s), "{s}: {all}");
    }
    // Its mass kept back by hand: the star the galaxy drew there, in its place.
    tell(
        &mut k,
        &sun,
        json!({"field":"body.mass","landmark":"gm_only"}),
    );
    let (mut p, _) = theirs(&mut k);
    let c = here(&near(&mut p));
    assert_ne!(c["luminosity_lsun"], here(&b)["luminosity_lsun"]);
    assert_eq!(c["system"], here(&b)["system"]);
}

/// One fact told to a role by name reaches its screen, when what the table knows is what lets it see the thing at all
/// (Mr. Wagyu's Scout: fog of war, then what everyone has been shown, then the orbits; 1 January 2027).
#[test]
fn a_fact_told_to_one_role_reaches_a_screen_that_sees_the_thing_through_another() {
    let mut k = kernel();
    done(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":crate::clock::present_s(),"edits":[
            {"address":TARN,"field":"orbit.semi_major_axis","value":9.4e10}]}),
        "authored",
    );
    let alone = scene(&mut k, "everyone", "u:kestrel");
    set(
        &mut k,
        json!({"address": TARN, "audience": "scout", "landmark": "gm_only"}),
    );
    set(
        &mut k,
        json!({"address": TARN, "audience": "scout", "landmark": "known", "field": "orbit.semi_major_axis"}),
    );
    let both = "everyone+scout";
    let mine = scene(&mut k, both, "u:kestrel");
    let copy = made(&mut k, json!({"audience": both}))["copy"].clone();
    let mut p = tarn_screen();
    take(&mut p, &copy);
    let theirs = scene(&mut p, both, "u:kestrel");
    let orbit = |s: &J| {
        let tarn = s["subjects"]
            .as_array()
            .unwrap()
            .iter()
            .find(|x| x["address"] == TARN)
            .cloned();
        tarn.and_then(|t| {
            t["facts"]
                .as_array()
                .unwrap()
                .iter()
                .find(|f| f["field"] == "orbit.semi_major_axis")
                .cloned()
        })
    };
    assert!(
        orbit(&mine).is_some_and(|f| f["value"].is_number()),
        "{:?}",
        orbit(&mine)
    );
    assert_eq!(orbit(&mine), orbit(&theirs));
    assert!(orbit(&alone).is_none_or(|f| f["value"].is_null()));
}
