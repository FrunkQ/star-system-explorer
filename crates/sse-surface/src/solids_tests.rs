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
        None,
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
        None,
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
        None,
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
        None,
    )
    .unwrap();
    assert_eq!(barely.arch_m, 0.0, "{barely:#?}");
}

/// Loose ground stands as nothing; a gentle step stays height map.
#[test]
fn loose_ground_and_gentle_sides_make_no_solid() {
    let s = table_settings();
    let r = rule("hoodoo");
    assert!(form(&r, &s, "tower", "regolith", 6.0, 18.0, 9.81, [0.5; 3], None).is_none());
    let c = rule("cliff-band");
    // A step 100 m long and 2 m high slopes about 11°: no cliff.
    assert!(form(&c, &s, "step", "sediment", 100.0, 2.0, 9.81, [0.5; 3], None).is_none());
    let face = form(
        &c, &s, "step", "sediment", 100.0, 20.0, 9.81, [0.5; 3], None,
    )
    .unwrap();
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

/// The cap is the topmost hard bed of the place's own beds and the band under
/// it the soft beds down to the next hard one; even rock (no contrast) wears
/// no undercut; no hard bed, no cap.
#[test]
fn caps_and_soft_bands_come_from_the_places_beds() {
    use crate::solids::{caprock, Beds};
    let s = table_settings();
    let r = rule("hoodoo");
    let mut seen_capped = false;
    for seed in 1..40u32 {
        let b = Beds {
            seed,
            bed_m: 2.0,
            contrast: 0.6,
            hard_share: 0.4,
            soluble_share: 0.0,
            foot_s_m: 100.0,
        };
        let (h, cap, runs) = caprock(&b, 18.0).unwrap();
        // The cap's top is its hard bed's top, so a feature whose top falls
        // inside a hard bed stands to that bed's top (at most one bed more).
        assert!(h <= 18.0 + 2.0 * 1.35 + 1e-9 && h > 0.0, "seed {seed}: {h}");
        if cap > 0.0 {
            seen_capped = true;
            let at = |z: f64| crate::ground::bed_at(seed, 100.0 + z, 2.0, 0.6, 0.4, 0.0);
            // The cap is hard rock, top to base.
            assert_eq!(at(h - 1e-6).hardness, 1.0, "seed {seed}");
            assert_eq!(at(h - cap + 1e-6).hardness, 1.0, "seed {seed}");
            assert!((at(h - 1e-6).top_m - 100.0 - h).abs() < 1e-9);
            // The runs, top down, are weak all through (no bed in them as
            // strong as the cap) and only such beds lie between them: the
            // first starts under the cap, the last ends on the foot or on
            // such a bed.
            let strong = |z: f64| {
                let x = at(z);
                x.hardness >= 1.0 && x.top_m - x.base_m >= cap - 1e-9
            };
            let mut above = h - cap;
            for run in &runs {
                assert!(
                    run[1] > run[0] && run[1] <= above + 1e-9,
                    "seed {seed}: {runs:?}"
                );
                let mut z = run[0] + 1e-6;
                while z < run[1] {
                    assert!(!strong(z), "seed {seed}: strong bed at {z} in {run:?}");
                    z = at(z).top_m - 100.0 + 1e-6;
                }
                let mut z = run[1] + 1e-6;
                while z < above {
                    assert!(strong(z), "seed {seed}: weak bed at {z} between runs");
                    z = at(z).top_m - 100.0 + 1e-6;
                }
                above = run[0];
            }
            if let Some(last) = runs.last() {
                assert!(last[0] < 1e-9 || strong(last[0] - 1e-6), "seed {seed}");
            }
            let solid = form(
                &r,
                &s,
                "tower",
                "sediment",
                6.0,
                18.0,
                9.81,
                [0.9, 0.5, 1.0],
                Some(&b),
            )
            .unwrap();
            assert!((solid.cap_m - cap).abs() < 1e-9 && (solid.height_m - h).abs() < 1e-9);
            // Every run is a band, worn no further than the rock over it holds.
            assert_eq!(solid.bands.len(), runs.len());
            for (band, run) in solid.bands.iter().zip(&runs) {
                assert_eq!(&band.soft_m, run);
                let lintel = (h - run[1]).max(cap);
                let holds = (1.0e6 * lintel / (3.0 * 2300.0 * 9.81)).sqrt();
                assert!(
                    band.undercut_m <= holds + 0.05 * holds,
                    "seed {seed}: {band:?}"
                );
                assert!(band.undercut_m <= 0.8 * solid.along_m + 1e-9 || solid.arch_m > 0.0);
            }
            let even = Beds { contrast: 0.0, ..b };
            let flat = form(
                &r,
                &s,
                "tower",
                "sediment",
                6.0,
                18.0,
                9.81,
                [0.9, 0.5, 1.0],
                Some(&even),
            )
            .unwrap();
            assert_eq!(flat.undercut_m, 0.0, "even rock wears evenly");
        }
    }
    assert!(seen_capped);
    let none = Beds {
        seed: 7,
        bed_m: 2.0,
        contrast: 0.6,
        hard_share: 0.0,
        soluble_share: 0.0,
        foot_s_m: 0.0,
    };
    let solid = form(
        &r,
        &s,
        "tower",
        "sediment",
        6.0,
        18.0,
        9.81,
        [0.9, 0.5, 1.0],
        Some(&none),
    )
    .unwrap();
    assert_eq!(
        (solid.cap_m, solid.holds_m, solid.undercut_m),
        (0.0, 0.0, 0.0)
    );
}

/// Only a caprock form reads its cap from the beds, and it stands only where
/// they give a cap over a soft band; a sea stack keeps its rule's shares.
#[test]
fn only_caprock_forms_read_the_beds() {
    use crate::solids::{caprock, caprock_holds, Beds};
    let s = table_settings();
    let stack = rule("sea-stack");
    let hoodoo = rule("hoodoo");
    assert!(!stack.caprock && hoodoo.caprock);
    let mut held = 0;
    let mut refused = 0;
    for seed in 1..60u32 {
        let b = Beds {
            seed,
            bed_m: 2.0,
            contrast: 0.5,
            hard_share: 0.4,
            soluble_share: 0.0,
            foot_s_m: 50.0,
        };
        let keyed = form(
            &stack,
            &s,
            "tower",
            "basalt",
            20.0,
            30.0,
            9.81,
            [0.9, 0.5, 1.0],
            None,
        )
        .unwrap();
        let bedded = form(
            &stack,
            &s,
            "tower",
            "basalt",
            20.0,
            30.0,
            9.81,
            [0.9, 0.5, 1.0],
            Some(&b),
        )
        .unwrap();
        assert_eq!(keyed, bedded, "a sea stack ignores the beds");
        let (_, cap, runs) = caprock(&b, 18.0).unwrap();
        if caprock_holds(&hoodoo, Some(&b), 18.0) {
            held += 1;
            assert!(cap > 0.0 && !runs.is_empty());
            let h = form(
                &hoodoo,
                &s,
                "tower",
                "sediment",
                6.0,
                18.0,
                9.81,
                [0.9, 0.5, 1.0],
                Some(&b),
            )
            .unwrap();
            assert!(
                h.undercut_m > 0.0,
                "a capped hoodoo over a soft band has a neck: {h:#?}"
            );
        } else {
            refused += 1;
        }
    }
    assert!(held > 0 && refused > 0, "{held} {refused}");
    assert!(
        caprock_holds(&hoodoo, None, 18.0),
        "unbedded ground does not refuse"
    );
}
