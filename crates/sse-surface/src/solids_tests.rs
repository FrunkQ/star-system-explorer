//! Standing rock and cliff faces: overhangs held by the cap's strength,
//! arches only where a fin wears through, nothing for loose ground.

use crate::landforms;
use crate::solids::{form, SolidRule, SolidSettings};

fn table_settings() -> SolidSettings {
    landforms::table()
        .solids
        .clone()
        .expect("the built-in table carries solids settings")
}

fn rule(id: &str) -> SolidRule {
    landforms::table()
        .rows
        .iter()
        .find(|r| r.id == id)
        .and_then(|r| r.solid.clone())
        .unwrap_or_else(|| panic!("row {id} has a solid rule"))
}

/// A hoodoo on Earth: a real overhang, never past what its cap holds up,
/// and further on a world of a third the gravity (Mars).
#[test]
fn an_overhang_never_reaches_past_what_its_cap_holds() {
    let s = table_settings();
    let r = rule("hoodoo");
    let earth = form(
        &r,
        &s,
        "tower",
        "sediment",
        6.0,
        18.0,
        9.81,
        [0.9, 0.5, 1.0],
    )
    .expect("a hoodoo's sides are cliffs");
    assert_eq!(earth.form, "standing");
    assert!(earth.undercut_m > 0.3, "{earth:#?}");
    assert!(earth.undercut_m <= earth.holds_m + 1e-9, "{earth:#?}");
    assert!(earth.undercut_m <= 0.8 * earth.along_m + 1e-9, "{earth:#?}");
    // Absolute, not only a ratio: 1 MPa rock, 2300 kg/m³, a 1.8 m cap under
    // 9.81 m/s² holds about √(1e6 × 1.8 / (3 × 2300 × 9.81)) ≈ 5.2 m.
    assert!((earth.holds_m - 5.16).abs() < 0.1, "{}", earth.holds_m);
    let mars = form(
        &r,
        &s,
        "tower",
        "sediment",
        6.0,
        18.0,
        3.72,
        [0.9, 0.5, 1.0],
    )
    .unwrap();
    assert!(
        mars.holds_m > 1.5 * earth.holds_m,
        "{} {}",
        mars.holds_m,
        earth.holds_m
    );
}

/// A fin worn through from both faces opens an arch no wider than its cap
/// spans; a fat one, or one barely worn, does not.
#[test]
fn an_arch_opens_only_where_a_fin_wears_through() {
    let s = table_settings();
    let r = rule("rock-fin");
    let thin = form(
        &r,
        &s,
        "ridge",
        "sediment",
        60.0,
        15.0,
        9.81,
        [0.0, 0.8, 1.0],
    )
    .unwrap();
    assert!(thin.arch_m > 1.0, "{thin:#?}");
    assert!(thin.arch_m <= thin.spans_m + 1e-9);
    assert!(thin.arch_m <= 1.6 * thin.across_m - 2.0 * thin.along_m + 1e-9);
    let barely = form(
        &r,
        &s,
        "ridge",
        "sediment",
        60.0,
        15.0,
        9.81,
        [1.0, 0.0, 0.0],
    )
    .unwrap();
    assert_eq!(barely.arch_m, 0.0, "{barely:#?}");
}

/// Loose ground stands as nothing; a gentle step stays height map.
#[test]
fn loose_ground_and_gentle_sides_make_no_solid() {
    let s = table_settings();
    let r = rule("hoodoo");
    assert!(form(&r, &s, "tower", "regolith", 6.0, 18.0, 9.81, [0.5; 3]).is_none());
    let c = rule("cliff-band");
    // A step 100 m long and 2 m high slopes about 11°: no cliff.
    assert!(form(&c, &s, "step", "sediment", 100.0, 2.0, 9.81, [0.5; 3]).is_none());
    let face = form(&c, &s, "step", "sediment", 100.0, 20.0, 9.81, [0.5; 3]).unwrap();
    assert_eq!(face.form, "face");
    assert!(face.side_deg >= s.cliff_from_deg);
}

/// The table checks a solid rule's numbers.
#[test]
fn a_bad_solid_rule_is_refused() {
    let mut t = (*landforms::table()).clone();
    let i = t.rows.iter().position(|r| r.id == "hoodoo").unwrap();
    t.rows[i].solid.as_mut().unwrap().form = "floating".into();
    assert!(t.check().unwrap_err().contains("solid form"));
}
