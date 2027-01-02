//! Tags that a flow's own blocks put on worlds and take off them. The worlds
//! are the real Solar System's; the chain is made as a person makes one.

use crate::sol_tests::{open_sol, send, SOL};
use crate::world_chains_tests::{load, named, read};
use crate::Kernel;
use serde_json::{json, Value as J};

/// A chain that reads a world's mass and puts `tag` on it above `above` kg.
fn tags_by_mass(id: &str, atom: &str, tag: &str, above: f64) -> Vec<J> {
    vec![
        json!({"make": "chain", "doc": {
            "format": "sse.flow/1", "id": id, "version": "0.1.0", "hook": id,
            "inputs": [{"name": "mass", "kind": "body.mass"}],
            "nodes": [{"id": "tag", "atom": atom, "params": {"above": above},
                       "config": {"tag": tag, "unit": "kg"}}],
            "wires": [{"from": "in.mass", "to": "tag.value"}]
        }}),
        json!({"attach": id, "starts": "world.resolved", "to": "world"}),
    ]
}

fn tags(k: &mut Kernel) -> J {
    send(
        k,
        json!({"op": "own_chains", "start": "world.resolved", "system": SOL}),
    );
    let r = send(k, json!({"op": "tags_in"}));
    assert_eq!(r["type"], "tags_read", "{r}");
    r["tags"]["things"].clone()
}

fn on<'a>(t: &'a J, thing: &str, tag: &str) -> Option<&'a J> {
    t[thing]["on"].as_array()?.iter().find(|x| x["tag"] == tag)
}

fn carrying(t: &J, tag: &str) -> Vec<String> {
    t.as_object()
        .unwrap()
        .keys()
        .filter(|a| on(t, a, tag).is_some())
        .cloned()
        .collect()
}

#[test]
fn a_block_in_a_flow_tags_the_worlds_it_holds_for_and_the_gm_has_the_last_word() {
    let mut k = open_sol(&[]);
    load(
        &mut k,
        tags_by_mass("local.heavy", "tag.add", "size.heavy", 1e26),
    );
    let r = read(&mut k);
    let (earth, jupiter) = (named(&r, "Earth"), named(&r, "Jupiter"));
    let t = tags(&mut k);
    // Jupiter, Saturn and Neptune (1.02e26 kg); Uranus is 8.7e25.
    assert_eq!(carrying(&t, "size.heavy").len(), 3, "{t}");
    let tag = on(&t, &jupiter, "size.heavy").expect("Jupiter is heavy");
    assert_eq!(
        (&tag["by"], &tag["flow"]),
        (&json!("flow"), &json!("local.heavy"))
    );
    assert!(
        (tag["why"][0]["value"].as_f64().unwrap() / 1.898e27 - 1.0).abs() < 0.01,
        "{tag}"
    );
    assert!(tag["at_s"].is_i64() || tag["at_s"].is_u64(), "{tag}");
    assert!(on(&t, &earth, "size.heavy").is_none());

    // One number of the flow changed: the tag follows.
    load(
        &mut k,
        tags_by_mass("local.heavy", "tag.add", "size.heavy", 1e24),
    );
    let t = tags(&mut k);
    assert!(on(&t, &earth, "size.heavy").is_some());

    // The GM holds it off one and puts it on another by hand.
    let moon = named(&r, "Moon");
    for (a, v) in [(&jupiter, false), (&moon, true)] {
        let r = send(
            &mut k,
            json!({"op": "set_authored", "edit": {"address": a,
            "field": "tag.size.heavy", "value": v, "occurred_at_s": 0}}),
        );
        assert_eq!(r["type"], "authored", "{r}");
    }
    let t = tags(&mut k);
    assert!(on(&t, &jupiter, "size.heavy").is_none());
    assert_eq!(t[&jupiter]["held"], json!(["size.heavy"]));
    assert_eq!(on(&t, &moon, "size.heavy").unwrap()["by"], "gm");

    // The flow taken away takes its tags with it, and not the GM's.
    load(&mut k, vec![]);
    let t = tags(&mut k);
    assert_eq!(carrying(&t, "size.heavy"), std::slice::from_ref(&moon));
}

#[test]
fn a_block_takes_off_what_another_flow_puts_on() {
    let mut k = open_sol(&[]);
    let mut items = tags_by_mass("local.heavy", "tag.add", "size.heavy", 1e26);
    items.extend(tags_by_mass(
        "local.not-the-heaviest",
        "tag.remove",
        "size.heavy",
        1e27,
    ));
    load(&mut k, items);
    let r = read(&mut k);
    let t = tags(&mut k);
    assert!(on(&t, &named(&r, "Jupiter"), "size.heavy").is_none());
    assert!(on(&t, &named(&r, "Saturn"), "size.heavy").is_some());
}

/// A tag may start a flow: the next chain in order runs where the first put
/// its tag, and nowhere else.
#[test]
fn a_flow_may_start_on_a_tag_another_flow_put_on() {
    let mut k = open_sol(&[]);
    let mut items = tags_by_mass("local.a-heavy", "tag.add", "size.heavy", 1e26);
    let mut next = tags_by_mass("local.b-marked", "tag.add", "marked", 0.0);
    next[1]["when"] = json!({"if": "tag", "tag": "size.heavy"});
    items.extend(next);
    load(&mut k, items);
    read(&mut k);
    let t = tags(&mut k);
    assert_eq!(carrying(&t, "marked"), carrying(&t, "size.heavy"));
    assert_eq!(carrying(&t, "marked").len(), 3);
}

#[test]
fn a_shipped_flow_that_names_a_tag_nobody_declares_is_refused() {
    let mut k = Kernel::new();
    let base = crate::block_maker_tests::pack("packs/base-physics/pack.json");
    let mut toy = crate::block_maker_tests::pack("tests/fixtures/packs/base-toy.json");
    let flow = &mut toy["provides"]["flows"][0];
    let from = flow["publishes"][0]["from"].clone();
    flow["nodes"]
        .as_array_mut()
        .unwrap()
        .push(json!({"id": "mark", "atom": "tag.add", "config": {"tag": "toy.found"}}));
    flow["wires"]
        .as_array_mut()
        .unwrap()
        .push(json!({"from": from, "to": "mark.value"}));
    let r = send(&mut k, json!({"op": "load_stack", "packs": [base, toy]}));
    assert_eq!(r["type"], "stack_rejected", "{r}");
    assert!(
        r["issues"].to_string().contains("names tag toy.found"),
        "{r}"
    );
    // Declared, it loads: physics may say a tag, and never read one.
    toy["provides"]["other"]["tags"] = json!({"groups": [{"id": "toy", "label": "Toy"}],
        "tags": [{"id": "toy.found", "label": "Found", "source": "derived"}]});
    let r = send(&mut k, json!({"op": "load_stack", "packs": [base, toy]}));
    assert_eq!(r["type"], "stack_loaded", "{r}");
}

/// A tag block added to one of the app's own flows, as a GM adds it on the
/// Physics screen: the kernel runs that flow itself at its start point, with
/// the tag block in it, and what the flow works out is the same.
#[test]
fn a_block_may_be_added_to_a_flow_the_kernel_runs_itself() {
    let mut k = open_sol(&[]);
    load(&mut k, vec![]);
    let was = read(&mut k);
    load(
        &mut k,
        vec![json!({"flow": "sse.base.moon-tides", "edits": [
            {"do": "add_node", "id": "found", "atom": "tag.add",
             "params": {"above": 1e12}, "config": {"tag": "pulled", "unit": "W"}},
            {"do": "wire", "from": "heat.power", "to": "found.value"}]})],
    );
    let r = read(&mut k);
    assert_eq!(r["facts"], was["facts"]);
    let t = tags(&mut k);
    assert!(!carrying(&t, "pulled").is_empty(), "{t}");
}
