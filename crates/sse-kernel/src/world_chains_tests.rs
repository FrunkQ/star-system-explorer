//! CT3: a chain of the campaign's own that sets a fact of a world, where a
//! condition holds. The worlds are the real Solar System's.

use crate::block_maker_tests::pack;
use crate::own_chains_tests::says;
use crate::sol_tests::{open_sol, send, SOL};
use crate::Kernel;
use serde_json::{json, Value as J};

/// A block of one number in, one out: `formula` in the letter x.
fn block(id: &str, formula: &str, kind: &str, example: [f64; 2]) -> J {
    json!({"make": "block", "form": {
        "id": id, "name": "A number from a number", "formula": format!("y = {formula}"),
        "letters": {"x": {"name": "what it is now", "kind": kind, "unit": "1", "from": {"is": "input"}}},
        "outputs": {"y": {"name": "what it becomes", "kind": kind, "unit": "1"}},
        "source": {"text": "A worked example", "url": "https://example.org/x", "where": "eq. 1"},
        "curious": "One number made into another.", "science": "Arithmetic.",
        "examples": [{"x": example[0], "y": example[1], "tolerance": 0.001}]
    }})
}

/// A chain that runs `formula` on one fact and sets another (or the same).
pub(crate) fn chain(
    name: &str,
    formula: &str,
    example: [f64; 2],
    reads: &str,
    sets: &str,
    when: J,
) -> [J; 3] {
    let (law, id) = (format!("local.{name}-law"), format!("local.{name}"));
    [
        block(&law, formula, "planet.bond_albedo", example),
        json!({"make": "chain", "chain": {"id": id, "from": law}}),
        json!({"attach": id, "starts": "world.resolved", "to": "world",
               "reads": {"x": reads}, "sets": {"y": sets}, "when": when}),
    ]
}

/// Alex's own example (23 Dec 2026): "mass > x kg and atmosphere oxygen
/// level < 25%". It halves the light the ground takes in.
fn alexs(name: &str) -> [J; 3] {
    chain(
        name,
        "(1 + x) / 2",
        [0.3, 0.65],
        "body.albedo",
        "body.albedo",
        json!({"if": "all", "of": [
            {"if": "range", "field": "body.mass", "above": 1e24},
            {"if": "range", "field": "atmosphere.composition.o2", "above": 0.0, "below": 0.25}
        ]}),
    )
}

pub(crate) fn set(items: impl IntoIterator<Item = J>) -> J {
    json!({"said": "Mine", "by": "gm", "items": items.into_iter().collect::<Vec<_>>()})
}

fn base() -> Vec<J> {
    vec![
        pack("packs/base-reference/pack.json"),
        pack("packs/base-physics/pack.json"),
        pack("packs/base-atlas/pack.json"),
    ]
}

/// Put `items` in force over the open system; none: the packs alone.
pub(crate) fn load(k: &mut Kernel, items: Vec<J>) {
    let mut packs = base();
    if !items.is_empty() {
        let r = send(k, json!({"op": "try_changes", "draft": set(items)}));
        assert_eq!(r["ok"], true, "{}", says(&r));
        packs.push(r["pack"].clone());
    }
    let r = send(k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
}

pub(crate) fn read(k: &mut Kernel) -> J {
    let r = send(k, json!({"op": "resolved_system", "system": SOL}));
    assert_eq!(r["type"], "system_resolved", "{r}");
    r
}

fn rows(k: &mut Kernel) -> Vec<J> {
    let r = send(
        k,
        json!({"op": "own_chains", "start": "world.resolved", "system": SOL}),
    );
    r["rows"]
        .as_array()
        .unwrap_or_else(|| panic!("{r}"))
        .clone()
}

pub(crate) fn named(r: &J, name: &str) -> String {
    r["facts"]
        .as_object()
        .unwrap()
        .iter()
        .find(|(_, f)| f["name"] == name)
        .unwrap_or_else(|| panic!("no {name}"))
        .0
        .clone()
}

fn surface<'a>(r: &'a J, a: &str) -> &'a J {
    r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .find(|s| s["address"] == a)
        .unwrap()
}

/// The world that meets the condition is marked and its climate follows; the
/// others are the same to the last bit, and so is the first once the chain
/// is taken away.
#[test]
fn a_chain_sets_a_fact_where_its_condition_holds_and_the_climate_follows() {
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let before = read(&mut k);
    let (earth, venus) = (named(&before, "Earth"), named(&before, "Venus"));
    load(&mut k, alexs("whiten").into());
    let with = read(&mut k);

    let was = before["facts"][&earth]["body.albedo"].as_f64().unwrap();
    let is = with["facts"][&earth]["body.albedo"].as_f64().unwrap();
    // Once, from the kernel's own value: never run on what it set itself.
    assert_eq!(is, (1.0 + was) / 2.0);
    let mark = &with["evidence"][&earth]["body.albedo"];
    assert_eq!(mark["evidence"], "own-chain", "{mark}");
    assert_eq!(mark["by"], "local.whiten");
    assert_eq!(mark["was"].as_f64(), Some(was));
    let because = mark["because"].as_str().unwrap();
    assert!(
        because.contains("mass above") && because.contains("below 0.25"),
        "{because}"
    );
    // Absolute: half the light taken in is a fourth root colder, 288 K to
    // about 242 K.
    let t = |r: &J| surface(r, &earth)["t_surface_now_k"].as_f64().unwrap();
    assert!((t(&before) - 288.0).abs() < 2.0, "{}", t(&before));
    assert!((t(&with) - 242.0).abs() < 3.0, "{}", t(&with));

    // Venus is as heavy and has no oxygen: not touched, to the last bit.
    assert_eq!(with["facts"][&venus], before["facts"][&venus]);
    assert_eq!(surface(&with, &venus), surface(&before, &venus));
    assert_eq!(with["evidence"][&venus], before["evidence"][&venus]);

    load(&mut k, vec![]);
    assert_eq!(read(&mut k), before);
}

/// The chain's own row says what it set, and why it did not for the rest.
#[test]
fn the_rows_say_what_was_set_and_what_was_not() {
    let mut k = open_sol(&[]);
    load(&mut k, alexs("whiten").into());
    let r = read(&mut k);
    let earth = named(&r, "Earth");
    let all = rows(&mut k);
    let set: Vec<&J> = all.iter().filter(|r| r.get("sets").is_some()).collect();
    assert_eq!(set.len(), 1, "{all:?}");
    assert_eq!(set[0]["thing"], earth.as_str());
    let s = &set[0]["sets"]["body.albedo"];
    assert_eq!(s["value"], r["facts"][&earth]["body.albedo"]);
    assert!(s["was"].as_f64().unwrap() < s["value"].as_f64().unwrap());
    assert!(all
        .iter()
        .filter(|r| r["thing"] != earth.as_str())
        .all(|r| r["held"].is_string()));
}

/// Two chains that keep changing each other stop at eight passes, are named,
/// and leave the kernel's values.
#[test]
fn a_loop_of_two_stops_and_names_both() {
    let earth_like = || json!({"if": "range", "field": "atmosphere.composition.o2", "above": 0.01});
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let before = read(&mut k);
    let earth = named(&before, "Earth");
    let mut items: Vec<J> = chain(
        "there",
        "1 - x",
        [0.3, 0.7],
        "body.albedo_geometric",
        "body.albedo",
        earth_like(),
    )
    .into();
    items.extend(chain(
        "back",
        "x / 10",
        [0.6, 0.06],
        "body.albedo",
        "body.albedo_geometric",
        earth_like(),
    ));
    load(&mut k, items);
    // a = 1 - g and g = a / 10 closes on a = 10 / 11, a tenth as far off
    // each time round: a loop that ends.
    let r = read(&mut k);
    let a = r["facts"][&earth]["body.albedo"].as_f64().unwrap();
    assert!((a - 10.0 / 11.0).abs() < 0.002, "{a}");

    // One that never does.
    let mut items: Vec<J> = chain(
        "there",
        "1 - x",
        [0.3, 0.7],
        "body.albedo_geometric",
        "body.albedo",
        earth_like(),
    )
    .into();
    items.extend(chain(
        "back",
        "1 * x",
        [0.6, 0.6],
        "body.albedo",
        "body.albedo_geometric",
        earth_like(),
    ));
    // A third beside them that settles still sets its value.
    items.extend(chain(
        "beside",
        "x / 2",
        [0.2, 0.1],
        "atmosphere.composition.o2",
        "body.porosity",
        earth_like(),
    ));
    load(&mut k, items);
    let r = read(&mut k);
    let (is, was) = (&r["facts"][&earth], &before["facts"][&earth]);
    for f in ["body.albedo", "body.albedo_geometric"] {
        assert_eq!(is[f], was[f], "{f}");
        assert_eq!(r["evidence"][&earth][f], before["evidence"][&earth][f]);
    }
    assert_eq!(surface(&r, &earth), surface(&before, &earth));
    assert_eq!(
        is["body.porosity"].as_f64().unwrap(),
        was["atmosphere.composition.o2"].as_f64().unwrap() / 2.0
    );
    let mine: Vec<J> = rows(&mut k)
        .into_iter()
        .filter(|r| r["thing"] == earth.as_str() && r["flow"] != "local.beside")
        .collect();
    assert_eq!(mine.len(), 2);
    for r in &mine {
        assert_eq!(
            r["held"],
            "it was still changing after 8 passes (local.back and local.there), so what the kernel works out stands"
        );
    }
}

/// A user's condition may read a class, a tag put on by hand, and a state
/// such as tidal locking.
#[test]
fn a_condition_may_read_a_class_a_tag_put_on_by_hand_and_tidal_locking() {
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let before = read(&mut k);
    let (earth, moon, mars) = (
        named(&before, "Earth"),
        named(&before, "Moon"),
        named(&before, "Mars"),
    );
    // Tidally locked, and what to, as facts of their own.
    assert_eq!(before["facts"][&moon]["spin.host_locked"], true);
    assert_eq!(before["facts"][&moon]["spin.locked_to"], earth.as_str());
    assert_eq!(before["facts"][&earth]["spin.host_locked"], false);
    // Three turns in two orbits is not locked.
    let mercury = named(&before, "Mercury");
    assert_eq!(before["facts"][&mercury]["spin.star_locked"], false);
    // One answer: what the fact says is what the climate and the ground read.
    for w in before["surfaces"].as_array().unwrap() {
        let at = w["address"].as_str().unwrap();
        assert_eq!(w["locked"], before["facts"][at]["spin.host_locked"], "{at}");
    }
    assert_eq!(surface(&before, &mercury)["locked"], false);
    let r = send(
        &mut k,
        json!({"op": "set_authored", "edit": {"address": mars, "field": "tag.haunted",
               "value": true, "occurred_at_s": 0}}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    let starts_for = |k: &mut Kernel, when: J| -> Vec<String> {
        let r = send(
            k,
            json!({"op": "starts_preview", "flow": "local.x", "system": SOL,
                   "starts": [{"at": "world.resolved", "when": when}]}),
        );
        r["rows"]
            .as_array()
            .unwrap_or_else(|| panic!("{r}"))
            .iter()
            .filter(|r| r["then"] == true)
            .map(|r| r["thing"].as_str().unwrap().to_string())
            .collect()
    };
    let locked = starts_for(
        &mut k,
        json!({"if": "is", "field": "spin.host_locked", "value": true}),
    );
    assert!(
        locked.contains(&moon) && !locked.contains(&earth),
        "{locked:?}"
    );
    // With another beside it: of all the locked, the Moon alone is locked to
    // the Earth.
    let both = starts_for(
        &mut k,
        json!({"if": "all", "of": [
            {"if": "is", "field": "spin.host_locked", "value": true},
            {"if": "is", "field": "spin.locked_to", "value": earth}
        ]}),
    );
    assert_eq!(both, std::slice::from_ref(&moon));
    // The tag a GM put on by hand, and a class: a label, read only to start.
    let tag = |t: &str| json!({"if": "tag", "tag": t});
    assert_eq!(
        starts_for(&mut k, tag("haunted")),
        std::slice::from_ref(&mars)
    );
    assert_eq!(
        starts_for(&mut k, tag("class:air/carbon-dioxide")),
        [mars.clone(), named(&before, "Venus")]
    );

    // And a chain that sets a fact by it.
    let mut items = alexs("whiten");
    items[2]["when"] = tag("haunted");
    load(&mut k, items.into());
    let r = read(&mut k);
    assert_eq!(r["evidence"][&mars]["body.albedo"]["evidence"], "own-chain");
    // Its group put out of sight (TG16) changes what screens show, and no more.
    for e in [
        json!({"op": "edit_tag", "id": "haunted", "label": "Haunted", "group": "mood",
               "group_label": "Mood"}),
        json!({"op": "edit_tag_group", "id": "mood", "carries": {"off": "yes"}}),
    ] {
        let r = send(&mut k, e);
        assert_ne!(r["type"], "error", "{r}");
    }
    assert_eq!(
        starts_for(&mut k, tag("haunted")),
        std::slice::from_ref(&mars)
    );
    let r = read(&mut k);
    assert_eq!(r["evidence"][&mars]["body.albedo"]["evidence"], "own-chain");
    assert_eq!(r["facts"][&earth], before["facts"][&earth]);
}

/// The physics that ships never starts on a label: only a user's or a
/// mod's may.
#[test]
fn a_shipped_flow_that_starts_on_a_class_or_a_tag_is_refused() {
    let mut packs = base();
    let flow = packs[1]["provides"]["flows"]
        .as_array_mut()
        .unwrap()
        .iter_mut()
        .find(|f| f["id"] == HEAT)
        .unwrap();
    flow["starts"][0]["when"] = json!({"if": "tag", "tag": "class:rocky"});
    let mut k = Kernel::new();
    let r = send(&mut k, json!({"op": "load_stack", "packs": packs}));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    let why = r["issues"].to_string();
    println!("{why}");
    assert!(why.contains(HEAT) && why.contains("class"), "{why}");
}

fn refused(k: &mut Kernel, items: Vec<J>) -> String {
    let r = send(k, json!({"op": "try_changes", "draft": set(items)}));
    assert_eq!(r["ok"], false, "{r}");
    says(&r)
}

#[test]
fn what_a_chain_may_not_set_is_refused_in_words() {
    let mut k = Kernel::new();
    load(&mut k, vec![]);
    for (fact, why) in [
        ("system.age", "the whole system's"),
        ("parent.body.albedo", "what the thing circles"),
        ("body.kind", "no number"),
        ("no.such", "no number"),
        ("body.mass", "it sets body.mass, which is ["),
    ] {
        let mut items = alexs("whiten");
        items[2]["sets"] = json!({"y": fact});
        let said = refused(&mut k, items.into());
        assert!(said.contains(why), "{fact}: {said}");
    }
    let mut early = alexs("whiten");
    early[2]["starts"] = json!("page.built");
    let said = refused(&mut k, early.into());
    assert!(said.contains("only from world.resolved"), "{said}");

    // One writer for each thing and fact, both named.
    let mut two: Vec<J> = alexs("whiten").into_iter().chain(alexs("bleach")).collect();
    let said = refused(&mut k, two.clone());
    assert!(
        said.contains("local.bleach and local.whiten both set body.albedo"),
        "{said}"
    );
    // For things of two kinds there is no clash.
    two[2]["to"] = json!("moon");
    two[5]["to"] = json!("planet");
    let r = send(&mut k, json!({"op": "try_changes", "draft": set(two)}));
    assert_eq!(r["ok"], true, "{}", says(&r));
}

const HEAT: &str = "sse.base.planet-heat";
const BULK: &str = "sse.base.planet-bulk";

/// CT3b: a GM gives a shipped flow another condition, or lets it run where
/// a world's facts are worked out; taking the change away gives it back.
#[test]
fn a_shipped_flows_start_can_be_changed_and_given_back() {
    let starts = |k: &mut Kernel, f: &str| {
        send(k, json!({"op": "flow_starts", "flow": f}))["flows"][0].clone()
    };
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let before = read(&mut k);
    let was = starts(&mut k, HEAT);
    assert!(was.get("shipped").is_none(), "{was}");
    assert!(was["not_at"]["light.asked"].is_string(), "{was}");

    let heavy = json!([{"at": "system.formed",
        "when": {"if": "range", "field": "body.mass", "above": 3e24}}]);
    // As the app keeps them; a test build works each out again to check it.
    k.kept.set_mode(sse_kept::Mode::On);
    let r = send(
        &mut k,
        json!({"op": "starts_preview", "flow": HEAT, "system": SOL, "starts": heavy}),
    );
    println!("preview {}", r["says"]);
    assert!(r["says"].as_str().unwrap().starts_with("Stops for "), "{r}");
    // The same after another chain came and went, with nothing worked out
    // again: what is kept still counts.
    load(&mut k, alexs("passing").into());
    load(&mut k, vec![]);
    let again = send(
        &mut k,
        json!({"op": "starts_preview", "flow": HEAT, "system": SOL, "starts": heavy}),
    );
    assert_eq!(again["says"], r["says"], "{again}");
    k.kept.set_mode(sse_kept::Mode::Check);

    let said = refused(
        &mut k,
        vec![json!({"set": HEAT, "starts": ["light.asked"]})],
    );
    assert!(said.contains("cannot start at light.asked"), "{said}");

    load(
        &mut k,
        vec![
            json!({"set": HEAT, "starts": heavy}),
            json!({"set": BULK, "starts": ["world.placed", "page.built", "world.resolved"]}),
        ],
    );
    let now = starts(&mut k, HEAT);
    assert_eq!(now["shipped"], was["starts"]);
    assert_ne!(now["starts"], was["starts"]);
    assert_eq!(starts(&mut k, BULK)["shown_only"], true);
    // Shown beside the kernel's own, which stands to the last bit.
    let earth = named(&before, "Earth");
    let row = rows(&mut k)
        .into_iter()
        .find(|r| r["thing"] == earth.as_str() && r["flow"] == BULK)
        .unwrap();
    let rho = row["values"]["body.bulk_density"]["value"]
        .as_f64()
        .unwrap();
    assert!((rho - 5513.0).abs() < 15.0, "{rho}");
    assert!(row.get("sets").is_none());
    // And the narrower start is the physics now: the dynamo reads no heat
    // flow on Triton, too light for it, while Earth's stands.
    let with = read(&mut k);
    let triton = named(&before, "Triton");
    let moment = |r: &J, a: &str| r["facts"][a]["body.magnetic_moment"].clone();
    assert_ne!(moment(&with, &triton), moment(&before, &triton));
    assert_eq!(moment(&with, &earth), moment(&before, &earth));

    // Told to start nowhere, it runs only when asked: no radiogenic heat,
    // which Earth's own field then goes without too.
    load(&mut k, vec![json!({"set": HEAT, "starts": []})]);
    let never = starts(&mut k, HEAT);
    assert_eq!(never["starts"], json!([]));
    assert_eq!(never["shipped"], was["starts"]);
    assert_ne!(
        moment(&read(&mut k), &earth),
        moment(&before, &earth),
        "it still runs"
    );

    load(&mut k, vec![]);
    assert_eq!(starts(&mut k, HEAT), was);
    // A world that lacks an input of the flow does not stop the change.
    let tried = send(
        &mut k,
        json!({"op": "try_changes", "draft": set([json!({"set": HEAT, "starts": heavy})]),
            "inputs": {HEAT: {}}, "world": {"system": SOL, "body": earth}}),
    );
    assert_eq!(tried["ok"], true, "{tried}");
    assert_eq!(read(&mut k), before);
}

/// "Run now for this world": a flow runs for any star or world on the facts
/// the kernel has of it, and what is not known is said.
#[test]
fn a_flow_runs_for_a_real_world_on_what_is_known_of_it() {
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let r = read(&mut k);
    let of = |k: &mut Kernel, flow: &str, body: &str| {
        let q = json!({"op": "derive", "flow": flow, "inputs": {},
            "world": {"system": SOL, "body": body}});
        send(k, q)
    };
    let (sun, earth) = (named(&r, "Sun"), named(&r, "Earth"));
    let near = |r: &J, kind: &str, want: f64, within: f64| {
        let v = r["values"][kind]["value"]
            .as_f64()
            .unwrap_or_else(|| panic!("{kind}: {r}"));
        assert!((v / want - 1.0).abs() < within, "{kind}: {v}");
    };
    let bulk = of(&mut k, "sse.base.planet-bulk", &earth);
    near(&bulk, "body.surface_gravity", 9.82, 0.01);
    let orbit = of(&mut k, "sse.base.orbit-basics", &earth);
    near(&orbit, "orbit.period", 365.25 * 86400.0, 0.002);
    let star = of(&mut k, "sse.base.star-main-sequence", &sun);
    near(&star, "star.effective_temperature", 5772.0, 0.03);
    // A moon is lit where its planet goes round the Sun, not a moon's orbit
    // away from it, and with no air is as warm as its light alone keeps it.
    const CLIMATE: &str = "sse.base.planet-climate";
    let moon = named(&r, "Moon");
    let card = |a: &str| surface(&r, a)["t_surface_now_k"].as_f64().unwrap();
    let lit = of(&mut k, CLIMATE, &moon);
    near(&lit, "planet.insolation", 1361.0, 0.003);
    near(&lit, "planet.surface_temperature", card(&moon), 1e-7);
    // One whose figure was measured runs too, near what was measured.
    let lit = of(&mut k, CLIMATE, &earth);
    near(&lit, "planet.surface_temperature", card(&earth), 0.02);
    let r = of(&mut k, "sse.base.ship-tank-wall", &earth);
    assert_eq!(
        r["message"], "ship.tank_pressure is not known for this world",
        "{r}"
    );
}

/// CT4b: magnetism, moon tides, the heat in young rock and tank walls are run
/// by the kernel as flows, so a change to one changes the worlds and ships,
/// and only those its condition is about.
#[test]
fn a_change_to_a_chain_the_kernel_runs_changes_the_worlds() {
    const FIELD: &str = "sse.base.body-magnetism";
    const TIDES: &str = "sse.base.moon-tides";
    const WALL: &str = "sse.base.ship-tank-wall";
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let before = read(&mut k);
    let [earth, jupiter, europa] = ["Earth", "Jupiter", "Europa"].map(|n| named(&before, n));
    let moment = |r: &J, a: &str| r["facts"][a]["body.magnetic_moment"].clone();
    for a in [&earth, &jupiter] {
        assert!(moment(&before, a).as_f64().unwrap() > 1e22, "{a}");
    }
    let tide = |r: &J, a: &str| surface(r, a)["tidal_w_m2"].as_f64().unwrap();
    assert!(tide(&before, &europa) > 1e-3, "{}", tide(&before, &europa));
    for f in [FIELD, TIDES] {
        let s = send(&mut k, json!({"op": "flow_starts", "flow": f}))["flows"][0].clone();
        assert_eq!(s["starts"][0]["at"], "world.resolved", "{s}");
        assert_ne!(s["shown_only"], true, "{s}");
    }

    // A field only for a dynamo wider than 10,000 km: Jupiter's, not Earth's.
    let wide = json!([{"at": "world.resolved",
        "when": {"if": "range", "field": "interior.dynamo_radius", "above": 1e7}}]);
    // Tides never.
    load(
        &mut k,
        vec![
            json!({"set": FIELD, "starts": wide}),
            json!({"set": TIDES, "starts": []}),
        ],
    );
    let with = read(&mut k);
    assert_eq!(moment(&with, &earth), J::Null);
    assert_eq!(moment(&with, &jupiter), moment(&before, &jupiter));
    assert_eq!(tide(&with, &europa), 0.0);
    assert_eq!(surface(&with, &jupiter), surface(&before, &jupiter));
    // The kernel runs them, so nothing shows them a second time.
    assert_eq!(rows(&mut k), Vec::<J>::new());

    // A tank's wall: with its chain told to start nowhere the ship has none.
    let walls = |k: &mut Kernel| {
        let build = crate::ship_sums_tests::example("kestrel");
        let r = send(k, json!({"op": "ship_sums", "build": build}));
        let from = r["sums"]["totals"]["mass_from"].as_object().unwrap();
        from.values().filter(|m| m["how"] == "wall").count()
    };
    assert!(walls(&mut k) > 0);
    load(&mut k, vec![json!({"set": WALL, "starts": []})]);
    assert_eq!(walls(&mut k), 0);

    load(&mut k, vec![]);
    assert_eq!(read(&mut k), before);
}

/// The heat a formed world got from aluminium-26 is worked out by its chain,
/// from the share its own star's cloud held.
#[test]
fn a_formed_worlds_makeup_runs_the_aluminium_chain() {
    use sse_physics::starts;
    const YOUNG: &str = "sse.base.planetesimal-water";
    let mut k = Kernel::new();
    load(&mut k, vec![]);
    let sys = "u:al/sys:1";
    send(
        &mut k,
        json!({"op": "open_universe", "id": "al", "seed": "al"}),
    );
    let a = send(
        &mut k,
        json!({"op": "adopt", "formation": {"seed": "al", "system": sys}}),
    );
    assert_eq!(a["type"], "adopted", "{a}");
    let run = send(
        &mut k,
        json!({"op": "run_formation", "seed": "al", "system": sys}),
    );
    let share = run["run"]["history"]["inheritance"]["al26_rel"]
        .as_f64()
        .unwrap();
    assert_ne!(share, 1.0);
    let r = send(&mut k, json!({"op": "read_composition", "system": sys}));
    assert_eq!(r["type"], "composition_read", "{r}");
    let worlds = run["run"]["protoplanets"].as_array().unwrap();
    let asked = worlds.iter().filter_map(|w| {
        let a = w["address"].as_str().unwrap();
        starts::last_asked(&k.physics, YOUNG, starts::MAKEUP_ASKED, a)
    });
    let shares: Vec<f64> = asked
        .map(|s| match s.facts["inheritance.al26_rel"] {
            sse_core::cbor::Value::Float(x) => x,
            ref v => panic!("{v:?}"),
        })
        .collect();
    assert!(!shares.is_empty());
    assert!(shares.iter().all(|x| *x == share), "{shares:?} {share}");
}
