//! V3's own 14 shipped saves (12 example systems and the two Local
//! Neighbourhood starmaps), one test per kind of content a GM puts in a save.
//!
//! The saves are `tests/fixtures/v3/shipped/` (test fixtures only, Alex 8 Dec
//! 2026; never shipped in the app), or `SSE_V3_SAVES` (a V3 `static/` folder)
//! to run the same tests over another set.

use serde_json::Value as Json;
use sse_import_v3::{import_into, import_json, Audience, Import};
use std::collections::{BTreeMap, BTreeSet};
use std::path::{Path, PathBuf};

fn folder() -> Option<PathBuf> {
    let repo = Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let candidates = [
        std::env::var_os("SSE_V3_SAVES").map(PathBuf::from),
        Some(repo.join("tests/fixtures/v3/shipped")),
    ];
    candidates.into_iter().flatten().find(|p| p.is_dir())
}

/// Every shipped save, by file name, with its text.
fn saves() -> Vec<(String, String)> {
    let dir = folder().expect("V3's shipped saves: tests/fixtures/v3/shipped/");
    let mut out = vec![];
    for sub in ["examples", "example-starmaps", "."] {
        let Ok(rd) = std::fs::read_dir(dir.join(sub)) else {
            continue;
        };
        let mut names: Vec<PathBuf> = rd.map(|e| e.unwrap().path()).collect();
        names.sort();
        for p in names {
            let n = p.file_name().unwrap().to_string_lossy().to_string();
            if n.ends_with("-System.json") || n.ends_with("-Starmap.json") {
                out.push((n, std::fs::read_to_string(&p).unwrap()));
            }
        }
    }
    out
}

fn all() -> Vec<(String, Import)> {
    saves()
        .into_iter()
        .map(|(n, t)| {
            let im = import_json(&t, "v3-shipped").unwrap_or_else(|e| panic!("{n}: {e}"));
            (n, im)
        })
        .collect()
}

fn raw_nodes(text: &str) -> Vec<Json> {
    let d: Json = serde_json::from_str(text).unwrap();
    match d.get("systems").and_then(Json::as_array) {
        Some(ss) => ss
            .iter()
            .flat_map(|s| s["system"]["nodes"].as_array().unwrap().clone())
            .collect(),
        None => d["nodes"].as_array().unwrap().clone(),
    }
}

fn total(f: impl Fn(&Import) -> usize) -> usize {
    all().iter().map(|(_, im)| f(im)).sum()
}

/// How many of the nodes the import leaves out (and names on the report)
/// satisfy `f`, over every shipped save: every ship and station, until ship
/// import is built, and the two hand-written rings with no edges (Andor's and
/// Calpamos's, in the sci-fi starmap), which SSE4's ring cannot hold.
fn on_left_out(f: impl Fn(&Json) -> bool) -> usize {
    saves()
        .iter()
        .flat_map(|(_, t)| raw_nodes(t))
        .filter(|n| {
            n["kind"] == "construct"
                || (n["roleHint"] == "ring" && n["radiusOuterKm"].as_f64().is_none())
        })
        .filter(|n| f(n))
        .count()
}

fn have() -> bool {
    assert_eq!(
        saves().len(),
        14,
        "V3 ships 12 example systems and 2 starmaps"
    );
    true
}

#[test]
fn every_save_imports_with_no_unknown_field_and_no_warning() {
    if !have() {
        return;
    }
    for (n, im) in all() {
        assert!(
            im.report.unclassified.is_empty(),
            "{n}: {:?}",
            im.report.unclassified
        );
        assert!(
            im.report.warnings.is_empty(),
            "{n}: {:?}",
            im.report.warnings
        );
    }
    assert_eq!(total(|im| im.report.counts.systems as usize), 96);
}

#[test]
fn keys_come_from_v3_ids_and_follow_the_grammar() {
    if !have() {
        return;
    }
    for (n, im) in all() {
        for a in im.facts.keys() {
            for s in &a.segments()[1..] {
                let k = s.key();
                assert!(
                    k.starts_with('@'),
                    "{n}: {a} is not in the authored namespace"
                );
                let k = &k[1..];
                assert!(k.len() <= 48, "{n}: {a}");
                assert!(
                    k.bytes()
                        .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == b'-'),
                    "{n}: {a}"
                );
            }
        }
    }
    let (_, sol) = all()
        .into_iter()
        .find(|(n, _)| n.starts_with("Sol_2030"))
        .unwrap();
    assert!(sol
        .facts
        .keys()
        .any(|a| a.to_string() == "u:v3-shipped/sys:@solar-system/body:@solar-system-earth"));
    assert!(sol
        .facts
        .keys()
        .any(|a| a.to_string() == "u:v3-shipped/sys:@solar-system/star:@solar-system-sun"));
}

#[test]
fn two_files_share_one_campaign() {
    if !have() {
        return;
    }
    let text = |p: &str| {
        saves()
            .into_iter()
            .find(|(n, _)| n.starts_with(p))
            .unwrap()
            .1
    };
    let a = import_json(&text("Sol_2030"), "c").unwrap();
    let taken: BTreeSet<String> = a
        .report
        .systems_keyed
        .iter()
        .map(|(_, ad)| ad.rsplit("sys:@").next().unwrap().to_string())
        .collect();
    // Sol 2030 and Sol (Expanse) both call their system `solar-system`.
    let b = import_into(&text("Sol_Expanse"), "c", &taken).unwrap();
    assert_eq!(a.report.systems_keyed[0].1, "u:c/sys:@solar-system");
    assert_eq!(b.report.systems_keyed[0].1, "u:c/sys:@solar-system-2");
    let mine: BTreeSet<_> = a.facts.keys().collect();
    assert!(
        b.facts.keys().all(|k| k.depth() == 1 || !mine.contains(k)),
        "no address shared"
    );
    assert_ne!(
        a.report.source, b.report.source,
        "each file has its own fingerprint"
    );
}

#[test]
fn names_are_typed_names() {
    if !have() {
        return;
    }
    let named: usize = saves()
        .iter()
        .flat_map(|(_, t)| raw_nodes(t))
        .filter(|n| n["name"].as_str().is_some_and(|s| !s.trim().is_empty()))
        .count();
    let imported = total(|im| {
        im.facts
            .iter()
            .filter(|(a, f)| f.contains_key("name") && a.depth() > 2)
            .count()
    });
    // Barycentres fold into their heaviest member on adopt, not here. Every
    // name arrives, or is named on the report as left out (ships, stations).
    assert_eq!(named, 715);
    let left: usize = total(|im| im.report.left_out.len());
    assert_eq!(left, on_left_out(|_| true));
    assert_eq!(left, 106, "104 ships and stations, 2 rings with no edges");
    assert_eq!(imported + left, named);
    assert_eq!(
        total(|im| im
            .facts
            .values()
            .filter(|f| f.contains_key("v3.name"))
            .count()),
        0
    );
}

#[test]
fn descriptions_and_notes_are_record_notes_with_audiences() {
    if !have() {
        return;
    }
    let notes = |tag: &str, who: Audience| {
        total(|im| {
            im.record
                .notes
                .iter()
                .filter(|n| n.tags == [tag] && n.audience == who)
                .count()
        })
    };
    assert_eq!(
        notes("description", Audience::Everyone),
        0,
        "public text is a fact"
    );
    let public = total(|im| {
        im.facts
            .values()
            .filter(|f| f.contains_key(sse_import_v3::DESCRIPTION))
            .count()
    });
    let left_out = on_left_out(|n| {
        n["description"]
            .as_str()
            .is_some_and(|t| !t.trim().is_empty())
    });
    assert_eq!(public + notes("description", Audience::Gm) + left_out, 619);
    // The five hidden ones were all on ships, left out with them.
    assert_eq!(notes("description", Audience::Gm), 0);
    for (_, im) in all() {
        for f in im.facts.values() {
            for k in ["v3.description", "v3.gmNotes", "v3.notes"] {
                assert!(!f.contains_key(k), "{k} still parked");
            }
        }
    }
}

#[test]
fn gm_notes_stay_gm_only() {
    if !have() {
        return;
    }
    let gm: Vec<_> = all()
        .into_iter()
        .flat_map(|(_, im)| im.record.notes)
        .filter(|n| n.tags == ["gm-notes"])
        .collect();
    let left_out = on_left_out(|n| n["gmNotes"].as_str().is_some_and(|t| !t.trim().is_empty()));
    assert_eq!(left_out, 55, "V3's GM notes are nearly all on ships");
    assert_eq!(gm.len() + left_out, 56);
    assert!(gm.iter().all(|n| n.audience == Audience::Gm));
}

#[test]
fn hidden_objects_are_gm_only() {
    if !have() {
        return;
    }
    let left_out = on_left_out(|n| n["object_playerhidden"] == true);
    assert_eq!(total(|im| im.record.hidden.len()) + left_out, 5);
    for (_, im) in all() {
        for h in &im.record.hidden {
            assert!(im
                .record
                .notes
                .iter()
                .filter(|n| &n.address == h)
                .all(|n| n.audience == Audience::Gm));
        }
    }
}

#[test]
fn ships_and_stations_are_left_out_and_named_until_ship_import() {
    if !have() {
        return;
    }
    let craft = total(|im| {
        im.facts
            .keys()
            .filter(|a| a.last().kind() == "craft")
            .count()
    });
    assert_eq!(craft, 0, "no ship comes in as a body (it read as a moon)");
    assert_eq!(total(|im| im.report.counts.constructs as usize), 104);
    let named = total(|im| {
        im.report
            .left_out
            .iter()
            .filter(|x| (x.kind == "ship" || x.kind == "station") && !x.name.is_empty())
            .count()
    });
    assert_eq!(named, 104, "every ship and station is named on the report");
}

#[test]
fn pictures_are_counted_not_lost() {
    if !have() {
        return;
    }
    let pics = total(|im| {
        im.report
            .not_carried
            .get("V3's own pictures (SSE4 draws its own)")
            .copied()
            .unwrap_or(0) as usize
    });
    let pics_left = on_left_out(|n| n.get("image").is_some_and(|i| i["custom"] != true));
    assert_eq!(pics + pics_left, 225);
    let models = total(|im| {
        im.report
            .not_carried
            .get("V3's bundled 3D models")
            .copied()
            .unwrap_or(0) as usize
    });
    // V3's three bundled models are all ships', left out with them.
    assert_eq!(models + on_left_out(|n| n.get("model").is_some()), 3);
    assert_eq!(models, 0);
}

#[test]
fn map_positions_clock_and_credits() {
    if !have() {
        return;
    }
    let carried = |k: &str| total(|im| im.report.carried.get(k).copied().unwrap_or(0) as usize);
    let not = |k: &str| total(|im| im.report.not_carried.get(k).copied().unwrap_or(0) as usize);
    assert_eq!(carried("map positions"), 84);
    assert_eq!(not("campaign clock and calendars"), 2);
    assert_eq!(not("the GM's own pack (rule-pack overrides)"), 1);
    let credits = total(|im| {
        im.record
            .credits
            .iter()
            .filter(|c| c.kind == "system")
            .count()
    });
    assert_eq!(credits, 84);
    for (_, im) in all() {
        for c in &im.record.credits {
            assert!(c.subjects.iter().all(|s| s.starts_with("u:")), "{c:?}");
        }
    }
}

#[test]
fn no_tag_is_parked_and_every_tag_has_an_outcome() {
    if !have() {
        return;
    }
    for (n, im) in all() {
        assert!(
            !im.facts.values().any(|f| f.contains_key("v3.tags")),
            "{n}: tags are labels or counted, never parked"
        );
        let raw: usize = saves()
            .into_iter()
            .filter(|(m, _)| *m == n)
            .flat_map(|(_, t)| raw_nodes(&t))
            .map(|x| x["tags"].as_array().map_or(0, Vec::len))
            .sum();
        let out: u32 = im.report.tags.values().sum::<u32>()
            - im.report
                .tags
                .get("value not carried (SSE4 tags have none)")
                .copied()
                .unwrap_or(0);
        let system_tags: usize = {
            let d: Json =
                serde_json::from_str(&saves().into_iter().find(|(m, _)| *m == n).unwrap().1)
                    .unwrap();
            match d.get("systems").and_then(Json::as_array) {
                Some(ss) => ss
                    .iter()
                    .map(|s| s["system"]["tags"].as_array().map_or(0, Vec::len))
                    .sum(),
                None => d["tags"].as_array().map_or(0, Vec::len),
            }
        };
        assert_eq!(out as usize, raw + system_tags, "{n}");
    }
}

#[test]
fn import_is_deterministic() {
    if !have() {
        return;
    }
    let a: BTreeMap<String, String> = all()
        .into_iter()
        .map(|(n, im)| (n, im.report.state_hash))
        .collect();
    let b: BTreeMap<String, String> = all()
        .into_iter()
        .map(|(n, im)| (n, im.report.state_hash))
        .collect();
    assert_eq!(a, b);
}
