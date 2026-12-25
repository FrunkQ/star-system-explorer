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
        canopy_m: 35.0,
        locked: false,
        fungi: true,
    }
}

fn grow(w: &PlantWorld, s: &str) -> Vec<PlantKind> {
    kinds(
        &params(),
        w,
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
