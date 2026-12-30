//! ED16: the figure a person typed last is the one that stands, whatever
//! date they were looking at when they typed it.
use crate::sol_tests::{open_sol_with, send, SOL};
use serde_json::{json, Value};

const YEAR: i64 = 31_557_600;
const MASS: &str = "body.mass";

fn mars() -> String {
    format!("{SOL}/body:mars")
}

fn mass(k: &mut crate::Kernel, branch: Option<&str>) -> f64 {
    let mut ask = json!({"op": "resolved_system", "system": SOL});
    if let Some(b) = branch {
        ask["branch"] = b.into();
    }
    let r = send(k, ask);
    r["facts"][mars()][MASS].as_f64().unwrap()
}

fn applied(k: &mut crate::Kernel, intent: Value) {
    let r = send(
        k,
        json!({"op": "send_intent", "seat": "gm", "at_s": 0, "intent": intent}),
    );
    assert_eq!(r["applied"]["type"], "authored", "{r}");
}

fn typed(k: &mut crate::Kernel, kg: f64, at_yr: i64) {
    applied(
        k,
        json!({"kind": "set_value", "address": mars(), "field": MASS, "value": kg, "at_yr": at_yr}),
    );
}

#[test]
fn a_figure_typed_at_an_earlier_date_stands_over_one_set_later() {
    let mut k = open_sol_with(&[], &[]);
    let was = mass(&mut k, None);
    typed(&mut k, 3.0e24, 4_600_000_000);
    typed(&mut k, 4.0e24, 4_568_000_000);
    assert_eq!(mass(&mut k, None), 4.0e24);
    // Several figures as one change, and an Undo, are edits like any other.
    applied(
        &mut k,
        json!({"kind": "set_values", "at_yr": 4_567_000_000_i64, "edits": [
            {"address": mars(), "field": "body.radius", "value": 5.0e6},
            {"address": mars(), "field": MASS, "value": 5.0e24}]}),
    );
    assert_eq!(mass(&mut k, None), 5.0e24);
    typed(&mut k, was, 4_566_000_000);
    assert_eq!(mass(&mut k, None), was);
}

#[test]
fn a_what_if_takes_the_last_figure_typed_too() {
    let mut k = open_sol_with(&[], &[]);
    typed(&mut k, 3.0e24, 4_600_000_000);
    let b = send(&mut k, json!({"op": "branch", "label": "try"}))["branch"]
        .as_str()
        .unwrap()
        .to_string();
    let edit = json!({"address": mars(), "field": MASS, "value": 4.0e24,
        "occurred_at_s": 4_568_000_000 * YEAR, "impossible": false});
    let r = send(
        &mut k,
        json!({"op": "branch_set", "branch": b, "edit": edit}),
    );
    assert_eq!(r["type"], "authored", "{r}");
    assert_eq!(mass(&mut k, Some(&b)), 4.0e24);
    assert_eq!(mass(&mut k, None), 3.0e24, "the main line is untouched");
}

/// With the campaign's clock moved, a system is read at its present: a figure
/// held for a date still to come is left there, and today's edit shows today.
#[test]
fn an_edit_is_never_pushed_past_the_present() {
    let mut k = open_sol_with(&[], &[]);
    let now = send(&mut k, json!({"op": "campaign_now"}))["at_s"]
        .as_i64()
        .unwrap();
    let r = send(
        &mut k,
        json!({"op": "set_campaign_now", "at_s": now + 10 * YEAR}),
    );
    assert_ne!(r["type"], "error", "{r}");
    let far = json!({"address": mars(), "field": MASS, "value": 9.0e24,
        "occurred_at_s": now + 1_000_000_000 * YEAR, "impossible": false});
    send(&mut k, json!({"op": "set_authored", "edit": far}));
    // One held on the universe's own dates, before the present, as a kept
    // look-ahead writes them: far later than a star's age read as a date.
    let kept = json!({"address": mars(), "field": MASS, "value": 8.0e24,
        "occurred_at_s": now - 1_000 * YEAR, "impossible": false});
    send(&mut k, json!({"op": "set_authored", "edit": kept}));
    assert_eq!(mass(&mut k, None), 8.0e24);
    typed(&mut k, 4.0e24, 4_568_000_000);
    assert_eq!(mass(&mut k, None), 4.0e24);
}
