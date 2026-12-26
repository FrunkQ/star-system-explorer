//! FG1: a person's figure, found in plain words, changed by a change set,
//! checked as a load checks it, warned about where it redraws, and taken
//! back by withdrawing the set.

use crate::block_maker_tests::{kernel, pack, send};
use crate::own_chains_tests::says;
use crate::Kernel;
use serde_json::{json, Value as J};

const STORMS: &str = "weather_formations/tropical.per_year_earth";

fn set(items: J) -> J {
    json!({"said": "A tweak", "by": "orac", "items": items})
}

fn tried(k: &mut Kernel, items: J) -> J {
    send(k, json!({"op": "try_changes", "draft": set(items)}))
}

fn load(k: &mut Kernel, more: &[J]) -> J {
    let mut packs = vec![
        pack("packs/base-physics/pack.json"),
        pack("packs/base-reference/pack.json"),
    ];
    packs.extend(more.iter().cloned());
    send(k, json!({"op": "load_stack", "packs": packs}))
}

/// The kernel with the pack the items build in force.
fn with(items: J) -> Kernel {
    let mut k = kernel();
    let r = tried(&mut k, items);
    assert_eq!(r["ok"], true, "{r}");
    let r = load(&mut k, &[r["pack"].clone()]);
    assert_eq!(r["type"], "stack_loaded", "{r}");
    k
}

fn figure(k: &mut Kernel, id: &str) -> J {
    let r = send(k, json!({"op": "figures", "ids": [id]}));
    assert_eq!(r["rows"].as_array().map(Vec::len), Some(1), "{id}: {r}");
    r["rows"][0].clone()
}

fn found(k: &mut Kernel, words: &str) -> Vec<String> {
    send(k, json!({"op": "figures", "find": words}))["rows"]
        .as_array()
        .unwrap()
        .iter()
        .map(|r| r["id"].as_str().unwrap().to_string())
        .collect()
}

/// What a person asks for in their own words is in the first few found.
#[test]
fn plain_words_find_the_figure() {
    let mut k = kernel();
    for (words, id) in [
        ("how often tropical storms happen", STORMS),
        (
            "dust storms more often",
            "weather_formations/dust.regional_per_year",
        ),
        ("crater frequency", "surface/impacts.chron_c"),
        (
            "volcanoes how high",
            "surface/impacts.volcanism.shield_height_m",
        ),
        (
            "radiation storms from the star",
            "nav/radiation.spe_per_year_1au",
        ),
        (
            "thunderstorms",
            "weather_formations/lightning.storms_per_1e4_km2",
        ),
    ] {
        let ids = found(&mut k, words);
        assert!(
            ids.iter().take(5).any(|x| x == id),
            "{words:?} should find {id} in its first five: {:?}",
            &ids[..ids.len().min(8)]
        );
    }
    let all = send(&mut k, json!({"op": "figures"}));
    assert!(all["total"].as_u64().unwrap() > 1500, "{}", all["total"]);
    let under = |u: &str| {
        all["groups"]
            .as_array()
            .unwrap()
            .iter()
            .find(|g| g["under"] == u)
            .cloned()
            .unwrap_or_else(|| panic!("no group {u}"))
    };
    assert!(under("weather_formations/")["not_yet"].is_null());
    assert!(under("block:sse.star.")["count"].as_u64().unwrap() > 0);
}

/// Every named figure is a number that reaches, starts inside its own usual
/// span and names its unit.
#[test]
fn every_named_figure_reaches_and_starts_inside_its_span() {
    let mut k = kernel();
    let mut n = 0;
    for p in ["base-weather", "base-climate", "base-surface", "base-nav"] {
        let m = pack(&format!("packs/{p}/pack.json"));
        for f in m["provides"]["other"]["figures"].as_array().unwrap() {
            let row = figure(&mut k, f["id"].as_str().unwrap());
            assert!(row["not_yet"].is_null(), "{row}");
            let (v, lo, hi) = (
                row["value"].as_f64().unwrap(),
                row["usual"][0].as_f64().unwrap(),
                row["usual"][1].as_f64().unwrap(),
            );
            assert!(lo <= v && v <= hi, "{row}");
            assert!(row["unit"].is_string(), "{row}");
            n += 1;
        }
    }
    assert_eq!(n, 46);
}

/// Every figure the list says reaches may really be set to a nudge of
/// itself, and lands: no id the list gives is one the door cannot open.
#[test]
fn every_listed_setting_opens_by_its_own_id() {
    let mut k = kernel();
    let groups = send(&mut k, json!({"op": "figures"}))["groups"].clone();
    for g in groups.as_array().unwrap() {
        let under = g["under"].as_str().unwrap();
        if under.starts_with("block:") || !g["not_yet"].is_null() {
            continue;
        }
        let rows = send(&mut k, json!({"op": "figures", "under": under}))["rows"].clone();
        let items: Vec<J> = rows
            .as_array()
            .unwrap()
            .iter()
            .map(|r| json!({"set": r["id"], "value": r["value"]}))
            .collect();
        let r = tried(&mut k, json!(items));
        assert_eq!(r["ok"], true, "{under}: {}", says(&r));
        assert_eq!(r["sets"][0]["lines"].as_array().unwrap().len(), items.len());
    }
}

/// Twice the storms: the line says from what to what, the warning says what
/// is redrawn, the built pack loads, the weather follows, and the figure
/// remembers what was shipped.
#[test]
fn a_figure_changes_reaches_the_weather_and_comes_back() {
    let mut k = kernel();
    let items = json!([{"set": STORMS, "value": 160}]);
    let r = tried(&mut k, items.clone());
    assert_eq!(r["ok"], true, "{r}");
    let line = r["sets"][0]["lines"][0].as_str().unwrap();
    assert!(line.contains("80 to 160 per year"), "{line}");
    let warns = r["sets"][0]["warns"].to_string();
    assert!(warns.contains("Redraws: Storms already drawn"), "{warns}");
    assert_eq!(
        r["pack"]["provides"]["other"]["weather_formations"]["tropical"]["per_year_earth"],
        160.0
    );
    let mut k = with(items);
    let row = figure(&mut k, STORMS);
    assert_eq!(
        (&row["value"], &row["shipped"]),
        (&json!(160.0), &json!(80.0))
    );
    assert_eq!(
        k.physics
            .read::<sse_weather::RuleBlock>()
            .unwrap()
            .formations
            .tropical
            .per_year_earth,
        160.0
    );
    // Withdrawn: the packs below are untouched, so it is 80 again, even
    // while the changed pack is still the one in force.
    let r = send(&mut k, json!({"op": "try_changes", "adopted": []}));
    assert!(r["pack"].is_null(), "{r}");
    assert_eq!(load(&mut k, &[])["type"], "stack_loaded");
    assert_eq!(figure(&mut k, STORMS)["value"], 80.0);
}

/// Outside the usual span is said and allowed; a figure the kernel does not
/// read yet, one that is no number, and one that is not there are refused
/// with why.
#[test]
fn it_warns_outside_the_usual_and_refuses_what_would_do_nothing() {
    let mut k = kernel();
    let r = tried(&mut k, json!([{"set": STORMS, "value": 5000}]));
    assert_eq!(r["ok"], true, "{r}");
    let warns = r["sets"][0]["warns"].to_string();
    assert!(
        warns.contains("usually 8 to 800; 5000 is allowed"),
        "{warns}"
    );
    for (id, why) in [
        ("light/x", "no figure"),
        ("patch_model/sun_radius_kpc", "does not reach yet"),
        ("weather_formations/tropical", "not a number"),
        ("weather_formations/tropical.nope", "no figure"),
        ("block:sse.nope/x", "no block"),
        ("block:sse.star.bv_from_teff/nope", ""),
    ] {
        let r = tried(&mut k, json!([{"set": id, "value": 1}]));
        assert_eq!(r["ok"], false, "{id}: {r}");
        assert!(says(&r).contains(why), "{id}: {}", says(&r));
    }
    let r = tried(&mut k, json!([{"set": STORMS}]));
    assert!(says(&r).contains("needs a value"), "{}", says(&r));
}

/// A value the settings cannot hold is refused before it is adopted, as a
/// load would refuse the pack; two ends of one span move in one set.
#[test]
fn a_set_is_read_as_a_load_reads_it_once_all_its_figures_are_in() {
    let mut k = kernel();
    let (lo, hi) = (
        "weather_giants/ovals.life_years.0",
        "weather_giants/ovals.life_years.1",
    );
    let r = tried(&mut k, json!([{"set": lo, "value": 400}]));
    assert_eq!(r["ok"], false, "a shortest life over the longest: {r}");
    let said = says(&r);
    assert!(said.contains("settings do not read"), "{said}");
    assert!(!said.contains("Load the stack without"), "{said}");
    let r = tried(
        &mut k,
        json!([{"set": lo, "value": 400}, {"set": hi, "value": 900}]),
    );
    assert_eq!(r["ok"], true, "{r}");
    // A whole number stays one, so a count still reads.
    with(json!([{"set": "surface/plates.plumes", "value": 16}]));
}

/// A block's own setting goes in as a block edit and keeps its range; a
/// number in a block's working becomes a working of the person's own, the
/// same but for that number.
#[test]
fn a_block_s_setting_and_its_number_both_change() {
    let mut k = kernel();
    let heat = "block:sse.heat.active_geology_lifetime/q_crit";
    let r = tried(&mut k, json!([{"set": heat, "value": 5}]));
    assert!(says(&r).contains("outside its range"), "{}", says(&r));
    // A change a flow's own checks notice waits for a person to confirm it.
    let r = tried(&mut k, json!([{"set": heat, "value": 0.03}]));
    assert_eq!(r["ok"], false, "{r}");
    assert!(
        !r["sets"][0]["checks"].as_array().unwrap().is_empty(),
        "{r}"
    );
    let mut k = with(json!([{"set": heat, "value": 0.0191}]));
    let row = figure(&mut k, heat);
    assert_eq!(
        (&row["value"], &row["shipped"]),
        (&json!(0.0191), &json!(0.019))
    );

    let share = "block:sse.coorbital.capture_share/k";
    let was = figure(&mut k, share)["value"].as_f64().unwrap();
    let run = |k: &Kernel| {
        k.physics
            .blocks()
            .run("sse.coorbital.capture_share", &[1e-3, 3.0])
    };
    let before = run(&kernel());
    let mut k = with(json!([{"set": share, "value": was * 2.0}]));
    let row = figure(&mut k, share);
    assert_eq!(row["value"].as_f64(), Some(was * 2.0));
    assert_eq!(row["shipped"].as_f64(), Some(was));
    if let (Ok(a), Ok(b)) = (before, run(&k)) {
        assert_ne!(a, b, "the block in force has the new number");
    }
    // Changed twice, in two sets: the second starts from the first.
    let r = send(
        &mut k,
        json!({"op": "try_changes",
            "adopted": [set(json!([{"set": share, "value": was * 2.0}]))],
            "draft": set(json!([{"set": share, "value": was * 3.0}]))}),
    );
    assert_eq!(r["ok"], true, "{r}");
    let boxes = r["pack"]["provides"]["boxes"].as_array().unwrap().len();
    assert_eq!(boxes, 1, "one working, revised: {r}");
}

/// Every block number the list says reaches opens as a working that builds,
/// all of them in one set at the value they have.
#[test]
fn every_listed_block_number_opens_by_its_own_id() {
    let mut k = kernel();
    let mut items = vec![];
    for g in send(&mut k, json!({"op": "figures"}))["groups"]
        .as_array()
        .unwrap()
    {
        let under = g["under"].as_str().unwrap();
        if !under.starts_with("block:") {
            continue;
        }
        let r = send(&mut k, json!({"op": "figures", "under": under}));
        assert_eq!(r["total"], g["count"], "{under} lists whole");
        for row in r["rows"].as_array().unwrap() {
            if row["not_yet"].is_null() {
                items.push(json!({"set": row["id"], "value": row["value"]}));
            }
        }
    }
    assert!(items.len() > 300, "{}", items.len());
    let n = items.len();
    let r = tried(&mut k, json!(items));
    assert_eq!(r["ok"], true, "{}\n{}", says(&r), r["sets"][0]["checks"]);
    assert_eq!(r["sets"][0]["lines"].as_array().unwrap().len(), n);
    let l = load(&mut k, &[r["pack"].clone()]);
    assert_eq!(l["type"], "stack_loaded", "{l}");
}

/// A figure of a by-id thing goes into the campaign's pack beside what the
/// pack already holds, naming what it replaces.
#[test]
fn a_thing_s_figure_replaces_that_thing_alone() {
    let mut k = kernel();
    let groups = send(&mut k, json!({"op": "figures"}))["groups"].clone();
    let by_id = groups
        .as_array()
        .unwrap()
        .iter()
        .map(|g| {
            g["under"]
                .as_str()
                .unwrap()
                .trim_end_matches('/')
                .to_string()
        })
        .filter(|k| sse_pack::keys::rule_of(k) == Some(sse_pack::keys::Rule::ById))
        .collect::<Vec<_>>();
    assert!(!by_id.is_empty(), "some by-id key reaches");
    for key in by_id {
        // The app loads every built-in pack; here, the ones that key needs.
        let needs: Vec<J> = sse_physics::floor()
            .iter()
            .filter(|p| p.provides.other.contains_key(&key))
            .map(|p| {
                pack(&format!(
                    "packs/{}/pack.json",
                    p.id.trim_start_matches("sse.")
                ))
            })
            .collect();
        let rows =
            send(&mut k, json!({"op": "figures", "under": format!("{key}/")}))["rows"].clone();
        let row = &rows[0];
        let v = row["value"].as_f64().unwrap();
        let r = tried(&mut k, json!([{"set": row["id"], "value": v}]));
        assert_eq!(r["ok"], true, "{row}: {r}");
        assert_eq!(
            r["pack"]["replaces"].as_array().map(Vec::len),
            Some(1),
            "{r}"
        );
        let l = load(&mut k, &[needs, vec![r["pack"].clone()]].concat());
        assert_eq!(l["type"], "stack_loaded", "{l}");
    }
}
