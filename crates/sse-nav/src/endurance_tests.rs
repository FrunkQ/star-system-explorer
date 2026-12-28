//! VS4: a long burn needs the fuel and the radiators for it.

use super::*;

fn rules() -> DesignRules {
    let text = include_str!("../../../packs/base-ships/pack.json");
    let v: serde_json::Value = serde_json::from_str(text).unwrap();
    serde_json::from_value(v["provides"]["other"]["ship_design"].clone()).unwrap()
}

/// A deuterium torch of 100 t, half of it fuel.
fn torch(accel_g: f64, exhaust_km_s: f64) -> crate::Ship {
    serde_json::from_value(serde_json::json!({
        "name": "Torch", "accel_g": accel_g, "exhaust_km_s": exhaust_km_s,
        "wet_t": 100.0, "dry_t": 50.0, "fuels": ["deuterium"],
    }))
    .unwrap()
}

fn with_panels(area_m2: f64) -> Totals {
    let bare = crate::build::totals(
        &serde_json::from_value(serde_json::json!({"name": "None", "parts": []})).unwrap(),
        &Palette::default(),
        &crate::build::Sheet {
            stores: &Stores::new(),
            alloys: &|_| None,
        },
        2026.0,
    );
    Totals {
        radiator_m2: area_m2,
        ..bare
    }
}

#[test]
fn radiators_decide_once_the_fuel_lasts() {
    let (rules, stores) = (rules(), Stores::new());
    // Half her mass at 1000 km/s: 14.2 hours at 1 g (ve / 2g, absolute).
    let ship = torch(1.0, 1000.0);
    let none = short_of_long(&ship, &with_panels(0.0), &rules, &stores).unwrap();
    assert!(none.contains("radiator and it has 0"), "{none}");
    let need = ship_sums(
        &ship,
        &SumsIn {
            rules: &rules,
            stores: &stores,
            shell_m2: None,
            waste_per_jet: None,
        },
    )
    .radiator_m2;
    assert!(need > 1000.0, "{need}");
    assert!(short_of_long(&ship, &with_panels(0.9 * need), &rules, &stores).is_some());
    assert_eq!(
        short_of_long(&ship, &with_panels(need), &rules, &stores),
        None
    );
}

#[test]
fn the_push_she_is_flown_at_is_the_one_asked() {
    let (rules, stores) = (rules(), Stores::new());
    let huge = with_panels(1.0e12);
    // At 12 g her fuel lasts 1.18 hours, too short; her people take 3 g, and at that it lasts 4.7.
    let mut ship = torch(12.0, 1000.0);
    assert_eq!(short_of_long(&ship, &huge, &rules, &stores), None);
    ship.g_limit = 12.0;
    let why = short_of_long(&ship, &huge, &rules, &stores).unwrap();
    assert!(
        why.starts_with("At 12.00 g its fuel lasts 70.8 minutes"),
        "{why}"
    );
}

#[test]
fn no_rule_no_long_burn() {
    let ship = torch(1.0, 1000.0);
    let bare = DesignRules {
        long_burn: None,
        ..rules()
    };
    assert!(short_of_long(&ship, &with_panels(1.0e12), &bare, &Stores::new()).is_some());
}
