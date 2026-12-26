//! VG4 checks: a world's numbers set its plants' proportions.

use crate::plants::*;
use sse_core::{Address, Seed};

fn params() -> PlantParams {
    PlantParams::from_packs(&[crate::scenario::base_life_pack()]).unwrap()
}

fn earth() -> PlantWorld {
    PlantWorld {
        gravity_m_s2: sse_core::sheet::G0,
        air_kg_m3: 1.2,
        wind_m_s: 4.0,
        photons_m2_s: 1.0e21,
        redness: 1.4,
        canopy_m: 35.0,
        locked: false,
        fungi: true,
    }
}

fn grow(w: &PlantWorld, s: &str) -> Vec<PlantKind> {
    set(w, &Chosen::default(), s)
}

fn set(w: &PlantWorld, chosen: &Chosen, s: &str) -> Vec<PlantKind> {
    kinds(
        &params(),
        w,
        chosen,
        Seed::from_text(s),
        &Address::universe("vg4").unwrap(),
    )
    .unwrap()
}

#[test]
fn stems_are_as_thick_as_gravity_and_wind_ask() {
    let w = earth();
    // A 20 m tree with a broad crown is some 0.3 to 0.5 m through on Earth.
    let d = stem_m(&w, 20.0, 8.0, 12.0).unwrap();
    assert!((0.3..0.5).contains(&d), "{d}");
    // Buckling: twice the gravity asks for √2 of the stem.
    let still = PlantWorld {
        wind_m_s: 0.0,
        ..w.clone()
    };
    let heavy = PlantWorld {
        gravity_m_s2: 2.0 * w.gravity_m_s2,
        ..still.clone()
    };
    let r = stem_m(&heavy, 20.0, 8.0, 12.0).unwrap() / stem_m(&still, 20.0, 8.0, 12.0).unwrap();
    assert!((r - sse_core::math::sqrt(2.0)).abs() < 1e-9, "{r}");
    // Light gravity, thick windy air: the wind decides.
    let blown = PlantWorld {
        gravity_m_s2: 1.4,
        air_kg_m3: 60.0,
        ..w
    };
    let calm = PlantWorld {
        wind_m_s: 0.0,
        ..blown.clone()
    };
    assert!(
        stem_m(&blown, 20.0, 8.0, 12.0).unwrap() > 3.0 * stem_m(&calm, 20.0, 8.0, 12.0).unwrap()
    );
}

#[test]
fn a_dim_world_grows_one_flat_layer() {
    let bright = grow(&earth(), "a");
    let dim = grow(
        &PlantWorld {
            photons_m2_s: 7.0e18,
            ..earth()
        },
        "a",
    );
    let tiers = |k: &[PlantKind]| {
        k.iter()
            .filter(|x| x.part == "tall")
            .map(|x| x.tiers)
            .max()
            .unwrap()
    };
    assert!(tiers(&bright) >= 4, "{}", tiers(&bright));
    assert_eq!(tiers(&dim), 1);
    assert!(dim
        .iter()
        .filter(|x| x.part == "tall")
        .all(|x| x.crown == 2.0));
}

#[test]
fn a_world_has_kinds_for_every_sun_height_and_rotters_only_where_something_rots() {
    for s in ["a", "b", "c", "d", "e"] {
        let k = grow(&earth(), s);
        assert_eq!(k.len(), 10);
        let tall: Vec<&PlantKind> = k.iter().filter(|x| x.part == "tall").collect();
        // A low sun's kind is slimmer than a high sun's.
        assert!(tall[0].sun_deg < tall[2].sun_deg);
        assert!(tall[0].width < tall[2].width, "{tall:#?}");
        for x in &k {
            assert!(x.stem > 0.0 && x.stem < 0.5, "{x:?}");
            assert!(x.height_m > 0.0 && x.leaf_m > 0.0 && x.width > 0.0, "{x:?}");
        }
        assert_eq!(k.iter().filter(|x| x.colour == "fungal").count(), 2);
    }
    let k = grow(
        &PlantWorld {
            fungi: false,
            ..earth()
        },
        "a",
    );
    assert!(k.iter().all(|x| x.part != "fungal"));
}

/// VG6: Earth, and a world much like it, keep branches and leaves; one little
/// like it grows other plans, and a lineage keeps one symmetry.
#[test]
fn the_less_like_earth_the_stranger_the_plants() {
    let strange = |w: &PlantWorld| {
        let mut n = 0;
        let mut of = 0;
        for i in 0..40 {
            for k in grow(w, &format!("s{i}")) {
                if k.part == "fungal" {
                    assert_eq!(k.plan, "branches");
                    continue;
                }
                of += 1;
                if k.plan != "branches" {
                    n += 1;
                    assert!(PLANS.contains(&k.plan.as_str()), "{}", k.plan);
                    assert!((2..=8).contains(&k.fold) && k.lobes <= 14, "{k:?}");
                    assert!(k.width <= 2.5 && k.twist.abs() <= 3.0, "{k:?}");
                }
            }
        }
        f64::from(n) / f64::from(of)
    };
    let near = PlantWorld {
        gravity_m_s2: 8.9,
        air_kg_m3: 1.5,
        ..earth()
    };
    let half = PlantWorld {
        gravity_m_s2: 7.0,
        air_kg_m3: 2.2,
        ..earth()
    };
    let far = PlantWorld {
        gravity_m_s2: 3.0,
        air_kg_m3: 6.0,
        redness: 9.0,
        locked: true,
        ..earth()
    };
    assert_eq!(strange(&earth()), 0.0);
    assert_eq!(strange(&near), 0.0);
    let (h, f) = (strange(&half), strange(&far));
    assert!((0.1..0.7).contains(&h), "{h}");
    assert!(f > 0.95, "{f}");
    // Heavier and lighter count alike: the nearness is a ratio's.
    let g = |x: f64| {
        unlike_earth(&PlantWorld {
            gravity_m_s2: sse_core::sheet::G0 * x,
            ..earth()
        })
        .unwrap()
    };
    assert!((g(1.7) - g(1.0 / 1.7)).abs() < 1e-12);
    // One lineage, one symmetry (a fan is flat whatever its kin are).
    for i in 0..20 {
        let ks = grow(&far, &format!("s{i}"));
        for l in ["flora", "second"] {
            let mut folds: Vec<u32> = ks
                .iter()
                .filter(|k| k.colour == l && k.plan != "branches" && k.plan != "fan")
                .map(|k| k.fold)
                .collect();
            folds.dedup();
            assert!(folds.len() <= 1, "{l} {folds:?}");
        }
    }
}

/// VG7: shapes named for a world are the ones it grows, whatever its physics
/// would give; a name nobody knows changes nothing.
#[test]
fn a_world_grows_the_shapes_it_is_set_to() {
    let plans = |w: &PlantWorld, shapes: &str| -> Vec<String> {
        let c = Chosen {
            shapes: Some(shapes.into()),
            ..Chosen::default()
        };
        (0..12)
            .flat_map(|s| set(w, &c, &format!("vg7-{s}")))
            .filter(|k| k.part != "fungal")
            .map(|k| k.plan)
            .collect()
    };
    let w = earth();
    let far = PlantWorld {
        gravity_m_s2: 1.4,
        air_kg_m3: 6.0,
        photons_m2_s: 1.0e18,
        locked: true,
        ..earth()
    };
    assert!(plans(&w, "sails").iter().all(|p| p == "sails"));
    assert!(plans(&far, "branches").iter().all(|p| p == "branches"));
    let two = plans(&w, "hoops, globes");
    assert!(two.iter().all(|p| p == "hoops" || p == "globes"));
    assert!(two.iter().any(|p| p == "hoops") && two.iter().any(|p| p == "globes"));
    let mixed = plans(&w, "branches,spiral");
    let odd = mixed.iter().filter(|p| *p == "spiral").count() as f64 / mixed.len() as f64;
    assert!((0.3..0.7).contains(&odd), "{odd}");
    assert_eq!(plans(&far, "triffids"), plans(&far, ""));
}

/// VG7: a thicker growth hides more ground the thicker it is set, leaves bare
/// ground bare, and never passes a full cover.
#[test]
fn a_thicker_growth_closes_what_grows_and_nothing_else() {
    let p = params();
    let (thick, jungle) = (&p.growths["thick"], &p.growths["jungle"]);
    for g in [thick, jungle] {
        assert_eq!(g.over(0.0), 0.0);
        assert_eq!(g.over(1.0), 1.0);
    }
    for c in [0.05, 0.2, 0.5, 0.8] {
        assert!(c < thick.over(c) && thick.over(c) < jungle.over(c) && jungle.over(c) < 1.0);
    }
    // Ground a third grown over is out of sight in a jungle.
    assert!(jungle.over(0.33) > 0.98);
}
