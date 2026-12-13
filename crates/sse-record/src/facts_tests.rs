use crate::facts::*;
use sse_core::cbor::Value;

fn table_json() -> serde_json::Value {
    let p = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("fact-table.json");
    serde_json::from_str(&std::fs::read_to_string(p).unwrap()).unwrap()
}

#[test]
fn the_built_in_table_reads_clean() {
    let t = FactTable::from_packs(&[("sse.kernel".into(), table_json())]).unwrap();
    assert!(t.get("body.mass").is_some());
    assert_eq!(
        t.get("atmosphere.composition.n2").unwrap().id,
        "atmosphere.composition.*"
    );
    assert_eq!(
        t.get("observe.except.players.body.mass").unwrap().id,
        "observe.except.**"
    );
    assert!(
        t.get("atmosphere.compositionx").is_none(),
        "a family needs its segment"
    );
}

#[test]
fn numbers_are_si_and_names_carry_no_unit() {
    let bad = |row: serde_json::Value| {
        FactTable::from_packs(&[("sse.x".into(), serde_json::json!({"kinds": [row]}))]).unwrap_err()
    };
    let e = bad(
        serde_json::json!({"id":"body.mass","shape":"number","unit":"g","stability":"settled","describes":"m"}),
    );
    assert!(e[0].contains("not an SI unit"), "{e:?}");
    let e = bad(
        serde_json::json!({"id":"body.mass_kg","shape":"number","unit":"kg","stability":"settled","describes":"m"}),
    );
    assert!(e[0].contains("carries no unit"), "{e:?}");
    let e = bad(
        serde_json::json!({"id":"body.mass","shape":"number","stability":"settled","describes":"m"}),
    );
    assert!(e[0].contains("needs its SI unit"), "{e:?}");
    for u in [
        "kg", "m s-1", "kg m-3", "W m-2", "rad", "1", "A m2", "Pa", "m2 s-3",
    ] {
        assert!(si_dimension(u).is_ok(), "{u}");
    }
    for u in ["au", "bar", "km", "yr", "g"] {
        assert!(si_dimension(u).is_err(), "{u}");
    }
}

#[test]
fn packs_name_their_facts_under_their_maker() {
    assert!(may_declare("sse.traveller", "traveller.zone").is_ok());
    assert!(may_declare("sse.traveller", "body.mass").is_ok());
    assert!(may_declare("acme.drives", "acme.drive.thrust").is_ok());
    assert!(may_declare("acme.drives", "body.thrust").is_err());
    assert!(may_declare("acme.drives", "sse.thing").is_err());
    assert!(may_declare("acme.drives", "misc.x").is_err());
    assert!(may_declare("local.mine", "local.mine.x").is_ok());
    assert!(may_declare("local.mine", "local.other.x").is_err());
}

#[test]
fn one_keeper_per_name_and_values_fit_their_shape() {
    let row = serde_json::json!({"kinds":[{"id":"body.mass","shape":"number","unit":"kg","stability":"settled","describes":"m"}]});
    let e =
        FactTable::from_packs(&[("sse.a".into(), row.clone()), ("sse.b".into(), row)]).unwrap_err();
    assert!(e[0].contains("one keeper"), "{e:?}");
    let t = FactTable::from_packs(&[("sse.kernel".into(), table_json())]).unwrap();
    assert!(t.check("body.mass", &Value::Float(5.0)).is_ok());
    assert!(t.check("body.mass", &Value::Text("heavy".into())).is_err());
    assert!(t.check("body.mass", &Value::Float(f64::NAN)).is_err());
    assert!(t.check("body.mass", &Value::Null).is_ok(), "null clears");
    assert!(
        t.check("mass_sun", &Value::Float(1.0)).is_err(),
        "an undeclared name is refused"
    );
    assert!(t.check("misc.anything", &Value::Float(1.0)).is_ok());
}
