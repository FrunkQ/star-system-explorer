//! SD4: the galaxy figures a pack names (`figures` in base-cosmology) reach
//! the galaxies. Each one is changed alone, as a campaign pack would, and
//! some answer about one galaxy must move; taken away again, the first
//! answers come back to the bit.

use crate::Kernel;
use serde_json::{json, Value};

/// A galaxy with a near-equal companion, two discs' tails and small ones too.
const AT: &str = "u:h2/cell:1.-1.-1/halo:0";
/// One whose tails gather into small galaxies of their own.
const GATHERS: &str = "u:h2/cell:1.0.0/halo:0";

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn base(pack: &str) -> Value {
    let at = std::path::Path::new(env!("CARGO_MANIFEST_DIR"))
        .join(format!("../../packs/{pack}/pack.json"));
    serde_json::from_str(&std::fs::read_to_string(at).unwrap()).unwrap()
}

/// The place a figure's id names in the built-in pack's blocks.
fn place<'a>(other: &'a mut Value, id: &str) -> &'a mut Value {
    let (key, path) = id.split_once('/').expect("key/path");
    let to = format!("/{key}/{}", path.replace('.', "/"));
    other.pointer_mut(&to).unwrap_or_else(|| panic!("no {id}"))
}

/// A campaign pack with one figure set.
fn with(id: &str, to: f64) -> Value {
    let mut other = base("base-cosmology")["provides"]["other"].clone();
    let at = place(&mut other, id);
    assert!(at.is_number() && at.as_f64() != Some(to), "{id}: {at}");
    *at = json!(to);
    let key = id.split_once('/').unwrap().0;
    json!({"format": "sse.pack/2", "id": "test.figure", "version": "0.1.0", "kind": ["physics"],
        "kernel_range": "^0.1", "licence": "Apache-2.0", "provides": {"other": {key: other[key]}}})
}

fn load(k: &mut Kernel, more: Option<Value>) {
    let mut packs = vec![base("base-physics")];
    packs.extend(more);
    let r = send(k, json!({"op":"load_stack","packs":packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
}

fn opened() -> Kernel {
    let mut k = Kernel::new();
    load(&mut k, None);
    send(&mut k, json!({"op":"open_universe","id":"h2","seed":"h2"}));
    k
}

fn chart(k: &mut Kernel) -> Value {
    let r = send(
        k,
        json!({"op": "galaxy_chart", "halo": AT, "cell": [1, -1, -1]}),
    );
    assert_eq!(r["type"], "galaxy_charted", "{r}");
    r["chart"].clone()
}

fn tails(k: &mut Kernel) -> Value {
    let of = |at: &str| {
        let r = send(
            k,
            json!({"op": "galaxy_tails", "address": at, "over_msun": 1e8}),
        );
        assert_eq!(r["type"], "galaxy_tails_read", "{r}");
        r["tails"].clone()
    };
    json!([AT, GATHERS].map(of))
}

/// Every named figure, at the top of its usual range, moves what a GM sees of
/// the galaxy; without the pack the first answers return exactly.
#[test]
fn every_named_galaxy_figure_reaches_a_galaxy() {
    let mut k = opened();
    let first = (chart(&mut k), tails(&mut k));
    let figures = base("base-cosmology")["provides"]["other"]["figures"].clone();
    let figures = figures.as_array().unwrap();
    assert!(figures.len() >= 17);
    let mut still = vec![];
    for f in figures {
        let id = f["id"].as_str().unwrap();
        load(&mut k, Some(with(id, f["usual"][1].as_f64().unwrap())));
        let same = if id.starts_with("galaxy_tails/") {
            tails(&mut k) == first.1
        } else {
            chart(&mut k) == first.0
        };
        if same {
            still.push(id);
        }
    }
    assert!(still.is_empty(), "these figures change nothing: {still:?}");
    load(&mut k, None);
    assert!((chart(&mut k), tails(&mut k)) == first);
}

/// The figures mean what their names say, on one galaxy.
#[test]
fn galaxy_figures_do_what_their_names_say() {
    let mut k = opened();
    let was = chart(&mut k);
    let mut at = |id: &str, to: f64| {
        load(&mut k, Some(with(id, to)));
        chart(&mut k)
    };
    let great = |c: &Value| c["mergers"].as_array().unwrap().len();
    let fell = |c: &Value| c["assembly"]["members"].as_u64().unwrap();
    assert!(great(&was) > 0);
    // Nothing drawn falling in: no collisions either, for they are the same
    // list. What is left is the one real neighbour that fell in (GW3).
    let none = at("cosmology/haloes.assembly.shmf_n0", 0.0);
    assert_eq!((great(&none), fell(&none)), (0, 1));
    // Half as many galaxies falling in: about half the members. (Up is
    // held by the galaxy's own mass: it cannot swallow more than it weighs.)
    let fewer = fell(&at("cosmology/haloes.assembly.shmf_n0", 0.105)) as f64;
    let times = fewer / fell(&was) as f64;
    assert!((0.35..0.7).contains(&times), "{times}");
    // The universe's present is the loaded pack's too (12 Gyr here).
    let now = at("cosmology/params.present_s", 378_691_200_000_000_000.0);
    let is = now["now_gyr"].as_f64().unwrap();
    assert!((is - 12.0).abs() < 0.02, "{is}");
}

/// A block edited in an open session reaches galaxies already worked out and
/// kept: here the web stops feeding every galaxy sooner.
#[test]
fn an_edited_law_reaches_a_galaxy_already_kept() {
    let mut k = opened();
    let was = chart(&mut k);
    let mut sooner = base("base-physics");
    let families = sooner["provides"]["formulas"].as_array_mut().unwrap();
    let mut atoms = families
        .iter_mut()
        .flat_map(|f| f["atoms"].as_array_mut().unwrap());
    let law = atoms.find(|a| a["id"] == "sse.web.feeding_ends").unwrap();
    law["equation"]["formula"] = json!("D = d / max(t - u, 1 / 10^12) / 2");
    for e in law["equation"]["examples"].as_array_mut().unwrap() {
        e["D"] = json!(e["D"].as_f64().unwrap() / 2.0);
    }
    let r = send(&mut k, json!({"op":"load_stack","packs":[sooner]}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let now = chart(&mut k);
    // Null: the web never stops.
    let fed = |c: &Value| c["fed_until_s"].as_f64().unwrap_or(f64::INFINITY);
    assert!(fed(&now) < 0.9 * fed(&was), "{} {}", fed(&now), fed(&was));
    load(&mut k, None);
    assert!(chart(&mut k) == was);
}

/// A cosmology that does not read refuses its pack by name.
#[test]
fn a_broken_cosmology_is_refused() {
    let mut bad = with("cosmology/haloes.assembly.shmf_n0", 2.0);
    bad["provides"]["other"]["cosmology"]["haloes"]["assembly"]["shmf_n0"] = json!("often");
    let r = send(&mut Kernel::new(), json!({"op":"load_stack","packs":[bad]}));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let why = r["issues"][0].as_str().unwrap();
    assert!(
        why.contains("test.figure") && why.contains("cosmology settings"),
        "{why}"
    );
}

/// The way Orac asks for it (FG1): the figure is found in plain words, set,
/// and the pack it makes keeps everything else, the present to the second.
#[test]
fn a_galaxy_figure_is_found_and_set() {
    let id = "cosmology/haloes.assembly.shmf_n0";
    let mut k = opened();
    let r = send(
        &mut k,
        json!({"op": "figures", "find": "how often galaxies collide"}),
    );
    let row = &r["rows"][0];
    assert_eq!(row["id"], id, "{r}");
    assert!(row["not_yet"].is_null(), "{row}");
    let r = send(
        &mut k,
        json!({"op": "try_changes", "draft": {"said": "More collisions", "by": "orac",
            "items": [{"set": id, "value": 0.35}]}}),
    );
    assert_eq!(r["ok"], true, "{r}");
    let fell = |c: &Value| c["assembly"]["members"].as_u64().unwrap();
    let was = fell(&chart(&mut k));
    load(&mut k, Some(r["pack"].clone()));
    let now = chart(&mut k);
    assert!(fell(&now) > was);
    let c = &r["pack"]["provides"]["other"]["cosmology"];
    let present = base("base-cosmology")["provides"]["other"]["cosmology"]["params"].clone();
    assert_eq!(c["params"], present);
}
