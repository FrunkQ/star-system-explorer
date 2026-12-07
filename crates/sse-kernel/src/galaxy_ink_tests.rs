//! G6: a galaxy's history edits are one authored fact on its halo, so they
//! save, undo and replay like any other, and every view of the galaxy reads
//! them. A write the halo cannot take is refused before anything is inked.

use crate::Kernel;
use serde_json::{json, Value};

fn open(seed: &str) -> Kernel {
    let mut k = Kernel::new();
    let r = k.handle_json(&format!(
        r#"{{"op":"open_universe","id":"{seed}","seed":"{seed}"}}"#
    ));
    assert!(r.contains("universe_opened"), "{r}");
    k
}

fn send(k: &mut Kernel, v: Value) -> Value {
    serde_json::from_str(&k.handle_json(&v.to_string())).unwrap()
}

fn ink(k: &mut Kernel, halo: &str, edits: Value) -> Value {
    send(
        k,
        json!({"op":"set_authored","edit":{"address":halo,"field":"galaxy.history_edits","value":edits,"occurred_at_s":0}}),
    )
}

#[test]
fn inked_history_is_a_fact_every_galaxy_read_follows() {
    let mut k = open("g3");
    let halo = send(&mut k, json!({"op":"home_galaxy"}))["home"]["halo"]
        .as_str()
        .unwrap()
        .to_string();
    let grown = send(&mut k, json!({"op":"galaxy_chart"}))["chart"].clone();
    assert_eq!(grown["edits"], json!([]), "{}", grown["edits"]);
    assert!(grown["compare"].is_null());

    let burst = json!([{"kind":"starburst","t_gyr":10.0,"gas_fraction":0.5}]);
    let r = ink(&mut k, &halo, burst.clone());
    assert_eq!(r["type"], "authored", "{r}");

    // The chart reads the inked edits from the record, with the ghost of the galaxy as grown.
    let inked = send(&mut k, json!({"op":"galaxy_chart"}))["chart"].clone();
    assert_eq!(inked["edits"], burst);
    assert!(!inked["compare"].is_null(), "{}", inked["compare"]);
    assert_ne!(inked["events"], grown["events"]);
    // Edits in the request still preview over the record: none shows the galaxy as grown.
    let preview = send(&mut k, json!({"op":"galaxy_chart","edits":[]}))["chart"].clone();
    assert_eq!(preview["edits"], json!([]));
    assert_eq!(preview["events"], grown["events"]);

    // Undo is the earlier value written back: the galaxy is as grown again.
    let r = ink(&mut k, &halo, Value::Null);
    assert_eq!(r["type"], "authored", "{r}");
    let back = send(&mut k, json!({"op":"galaxy_chart"}))["chart"].clone();
    assert_eq!(back["edits"], json!([]));
    assert_eq!(back["events"], grown["events"]);
}

#[test]
fn a_write_the_halo_cannot_take_is_refused() {
    let mut k = open("g3");
    let halo = send(&mut k, json!({"op":"home_galaxy"}))["home"]["halo"]
        .as_str()
        .unwrap()
        .to_string();
    let burst = json!([{"kind":"starburst","t_gyr":10.0,"gas_fraction":0.5}]);
    for (address, edits) in [
        // Not a catalogued halo.
        ("u:g3/halo:milky-way-like".to_string(), burst.clone()),
        ("u:g3/cell:0.0.0/halo:99999".to_string(), burst.clone()),
        // Not edits, or not edits this halo can take.
        (halo.clone(), json!("a starburst")),
        (
            halo.clone(),
            json!([{"kind":"remove_merger","index":99999}]),
        ),
        (
            halo.clone(),
            json!([{"kind":"starburst","t_gyr":10.0,"gas_fraction":2.0}]),
        ),
    ] {
        let r = ink(&mut k, &address, edits.clone());
        assert_eq!(r["type"], "error", "{address} {edits}: {r}");
    }
    // The same check holds for a batch.
    let r = send(
        &mut k,
        json!({"op":"set_authored_batch","occurred_at_s":0,"edits":[{"address":halo,"field":"galaxy.history_edits","value":[{"kind":"remove_merger","index":99999}]}]}),
    );
    assert_eq!(r["type"], "error", "{r}");
    let chart = send(&mut k, json!({"op":"galaxy_chart"}))["chart"].clone();
    assert_eq!(chart["edits"], json!([]));
}
