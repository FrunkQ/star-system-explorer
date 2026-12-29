//! BE6 (block editing design section 12): a world's temperature is one block,
//! `sse.climate.equilibrium_temperature`, run wherever a world's warmth is
//! worked out. A GM's new working for it, made and adopted through the real
//! change-set path (`try_changes`, BE3), reaches Sol's worlds; withdrawing it
//! returns every one of them bit for bit.

use crate::sol_tests::{open_sol_with, send, SOL};
use serde_json::{json, Value};

/// The bare-world temperature as shipped, times a GM's factor: the same
/// inputs and output as the block, so it keeps the contract.
fn warmer(factor: f64) -> Value {
    json!({
        "format": "sse.box/1", "id": "local.warmer", "version": "1.0.0",
        "inputs": [{"name": "flux", "kind": "planet.insolation"},
                   {"name": "albedo", "kind": "planet.bond_albedo"}],
        "nodes": [
            {"id": "base", "atom": "sse.climate.equilibrium_temperature"},
            {"id": "k", "atom": "sse.model.number", "config": {
                "name": "a GM's warming factor", "value": factor, "unit": "1", "range": [0.5, 2],
                "grade": "assumed",
                "source": {"text": "A made-up factor", "url": "https://example.org/fit", "where": "Table 1"}}},
            {"id": "eq", "atom": "sse.math.equation", "config": {
                "name": "Bare warmth with a factor", "formula": "T2 = k * T0",
                "inputs": {"k": {"kind": "model.number", "unit": "1", "name": "the factor"},
                           "T0": {"kind": "planet.equilibrium_temperature", "unit": "K", "name": "bare warmth as built"}},
                "outputs": {"T2": {"kind": "planet.equilibrium_temperature", "unit": "K", "name": "bare warmth with the factor"}},
                "source": {"text": "A worked example", "url": "https://example.org/def", "where": "eq. 1"},
                "explain": {"curious": "Bare warmth, nudged by a factor.", "science": "Energy balance times an assumed factor."},
                "examples": [{"k": 2.0, "T0": 100.0, "T2": 200.0}]}}
        ],
        "wires": [
            {"from": "in.flux", "to": "base.flux"}, {"from": "in.albedo", "to": "base.albedo"},
            {"from": "base.teq", "to": "eq.T0"}, {"from": "k.value", "to": "eq.k"}
        ],
        "outputs": [{"name": "teq", "from": "eq.T2"}]
    })
}

/// The campaign pack a GM gets by adopting the factor with every departure
/// the kernel lists confirmed (design 6.3).
fn campaign_pack(factor: f64) -> Value {
    let mut k = crate::sol_tests::open_sol_with(&[], &[]);
    let items = vec![
        json!({"make": "box", "doc": warmer(factor)}),
        json!({"fill": "sse.climate.equilibrium_temperature", "with": {"box": "local.warmer"}}),
    ];
    let set = |items: &[Value]| json!({"said": "Warmer worlds", "by": "gm", "items": items});
    let r = send(&mut k, json!({"op": "try_changes", "draft": set(&items)}));
    assert_eq!(r["type"], "changes_tried", "{r}");
    let s = &r["sets"][0];
    assert_eq!(s["problems"], json!([]), "{s}");
    let mut all = items.clone();
    for c in s["checks"].as_array().unwrap() {
        all.push(c["departs"].clone());
    }
    let r = send(&mut k, json!({"op": "try_changes", "draft": set(&all)}));
    assert_eq!(r["sets"][0]["applies"], true, "{r}");
    r["pack"].clone()
}

fn stack(more: &[Value]) -> Value {
    let root = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../..");
    let read = |p: &str| -> Value {
        serde_json::from_str(&std::fs::read_to_string(root.join(p)).unwrap()).unwrap()
    };
    let mut packs = vec![
        read("packs/base-reference/pack.json"),
        read("packs/base-physics/pack.json"),
    ];
    packs.extend(more.iter().cloned());
    json!({"op": "load_stack", "packs": packs})
}

fn resolve(k: &mut crate::Kernel) -> Value {
    let r = send(k, json!({"op": "resolved_system", "system": SOL}));
    assert_eq!(r["type"], "system_resolved", "{r}");
    r
}

/// How much warmer than `bare` K a world's own stated air keeps its ground.
fn held_in_k(row: &Value, bare: f64) -> f64 {
    let of = |k: &str| row[k].as_f64().unwrap_or_else(|| panic!("{k}: {row}"));
    let Some(pa) = row["atmosphere.surface_pressure"].as_f64() else {
        return 0.0;
    };
    let share = |(k, x): (&String, &Value)| {
        let gas = k.strip_prefix("atmosphere.composition.")?;
        Some((gas.to_string(), x.as_f64()?))
    };
    let shares = row.as_object().unwrap().iter().filter_map(share).collect();
    let r = of("body.radius");
    let gravity = sse_core::sheet::G * of("body.mass") / (r * r);
    sse_air::ground_k(bare, pa, gravity, &shares, None, None).unwrap() - bare
}

/// Each Sol world's surface temperature now, by name.
fn temperatures(r: &Value) -> Vec<(String, f64)> {
    r["surfaces"]
        .as_array()
        .unwrap()
        .iter()
        .map(|s| {
            let a = s["address"].as_str().unwrap();
            let name = r["facts"][a]["name"].as_str().unwrap_or(a).to_string();
            (name, s["t_surface_now_k"].as_f64().unwrap())
        })
        .collect()
}

#[test]
fn a_gm_factor_on_bare_warmth_reaches_every_world_and_withdrawing_it_returns_each_bit_for_bit() {
    let factor = 1.05;
    let campaign = campaign_pack(factor);
    let mut k = open_sol_with(&[], &[]);
    let before = resolve(&mut k);
    let r = send(&mut k, stack(std::slice::from_ref(&campaign)));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let after = resolve(&mut k);
    let (t0, t1) = (temperatures(&before), temperatures(&after));
    assert_eq!(t0.len(), t1.len());
    // A world with a stated temperature keeps it (a measurement is what was
    // seen). Every other world is the block's answer, so the factor reaches
    // its bare warmth whole, and its air holds in on top what it holds in at
    // that warmth: nothing at all where there is no air.
    let rows = before["facts"].as_object().unwrap();
    let row = |name: &str| {
        let named = |r: &&Value| r["name"] == name;
        rows.values()
            .find(named)
            .unwrap_or_else(|| panic!("{name}"))
    };
    let (mut moved, mut airy) = (0, 0);
    for ((name, a), (_, b)) in t0.iter().zip(&t1) {
        let row = row(name);
        if row["planet.surface_temperature"].is_number() {
            assert!((b - a).abs() < 1e-9 * a, "{name}: {a} K -> {b} K");
        } else {
            let held = |bare: f64| held_in_k(row, bare);
            // Bare warmth, from the warmth under the air it has.
            let bare = (0..8).fold(*a, |bare, _| a - held(bare));
            let due = factor * bare + held(factor * bare);
            assert!(
                (b - due).abs() < 1e-9 * a,
                "{name}: {a} K -> {b} K, not the {due} its bare warmth and air come to"
            );
            airy += usize::from(held(*a) > 0.0);
            moved += 1;
        }
    }
    // Absolute, not a ratio: the Moon's bare-world temperature as shipped
    // is 270 K, so the factor puts it at 284 K.
    let moon = |t: &[(String, f64)]| t.iter().find(|(n, _)| n == "Moon").unwrap().1;
    assert!((moon(&t0) - 270.34).abs() < 0.01, "{}", moon(&t0));
    assert!((moon(&t1) - 283.85).abs() < 0.01, "{}", moon(&t1));
    assert!(moved >= 25, "{moved} worlds followed the block");
    assert!(airy >= 1, "no world's air held any heat in");
    // Withdrawing the change set, on the same kernel, returns every world
    // and every tile as it was, bit for bit: nothing kept outlives the edit.
    let r = send(&mut k, stack(&[]));
    assert_eq!(r["type"], "stack_loaded", "{r}");
    let again = resolve(&mut k);
    assert!(
        again == before,
        "withdrawn, Sol differs from before the edit"
    );
}

/// A grown system: formation adopts its worlds and the surface works out
/// each one's warmth by date from its star's life line (the surface's star
/// climate). The GM's factor reaches every world there too, and withdrawing
/// it returns the system as it was.
#[test]
fn a_gm_factor_on_bare_warmth_reaches_a_grown_system() {
    let factor = 1.05;
    let campaign = campaign_pack(factor);
    // Which grown worlds are bare (no oceans, no CO2 air: no greenhouse) is
    // drawn, so take the first formation seed that grows at least one; every
    // seed tried must still be warmer everywhere and never past the factor.
    let mut tried = Vec::new();
    for n in 1..=20 {
        let seed = format!("adopt-{n}");
        let mut k = crate::Kernel::new();
        let r = send(&mut k, stack(&[]));
        assert_eq!(r["type"], "stack_loaded", "{r}");
        send(
            &mut k,
            json!({"op": "open_universe", "id": "home", "seed": "home"}),
        );
        let form =
            json!({"seed": seed, "system": "u:home/sys:5", "star_pins": {"primary_mass": 1.0}});
        let r = send(&mut k, json!({"op": "adopt", "formation": form}));
        assert_eq!(r["type"], "adopted", "{r}");
        let ask = json!({"op": "resolved_system", "system": "u:home/sys:5"});
        let before = send(&mut k, ask.clone());
        assert_eq!(before["type"], "system_resolved", "{before}");
        let r = send(&mut k, stack(std::slice::from_ref(&campaign)));
        assert_eq!(r["type"], "stack_loaded", "{r}");
        let after = send(&mut k, ask.clone());
        let (t0, t1) = (temperatures(&before), temperatures(&after));
        assert!(!t0.is_empty());
        let mut whole = 0;
        for ((name, a), (_, b)) in t0.iter().zip(&t1) {
            // Warmer everywhere; by the whole factor where nothing but
            // starlight warms the world (no air's greenhouse, no own heat of
            // a giant).
            assert!(b > a, "{seed} {name}: {a} K -> {b} K");
            // Never past the factor, but where a sea gives a warmer air more
            // vapour, which holds in more heat (AG1).
            let wet = before["facts"][name]["hydrosphere.water_mass"].as_f64() > Some(0.0);
            assert!(
                wet || *b <= factor * a + 1e-9 * a,
                "{seed} {name}: {a} K -> {b} K"
            );
            if (b - factor * a).abs() < 1e-9 * a {
                whole += 1;
            }
        }
        let r = send(&mut k, stack(&[]));
        assert_eq!(r["type"], "stack_loaded", "{r}");
        let again = send(&mut k, ask);
        assert!(
            again == before,
            "{seed}: withdrawn, the grown system differs from before the edit"
        );
        if whole > 0 {
            return;
        }
        tried.push(format!("{seed}: {t0:?} -> {t1:?}"));
    }
    panic!("no seed grew a bare world: {tried:#?}");
}
