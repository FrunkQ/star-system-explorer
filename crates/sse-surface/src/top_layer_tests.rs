use super::*;

fn base() -> TopLayerSettings {
    crate::scenario::settings().top_layer
}

const GYR_S: f64 = 1.0e9 * 3.155_76e7;

#[test]
fn base_pack_names_every_material_with_optics() {
    let s = base();
    for role in ["ice", "dust", "red", "dark"] {
        let m = s.materials.iter().find(|x| x.role == role).expect(role);
        let w = grain_albedos(m).unwrap_or_else(|| panic!("{role}: no optics on its row"));
        assert!(w.iter().all(|x| (0.0..=1.0).contains(x)), "{role}: {w:?}");
    }
}

/// With no organics carried, the dust's share is PQ12's lag share exactly:
/// the old two-material case.
#[test]
fn no_organics_is_the_old_lag() {
    let mut s = base();
    s.snow_organic_share = 0.0;
    for f in [0.0, 1e-16, 1e-14, 1e-12] {
        let tl = TopLayer::new(&s, f, 0.0).expect("layer");
        for t in [1e12, 1e14, 1e16, 4.0 * GYR_S] {
            let d = run("sse.surface.ice_dust_lag", &[t, 0.9, 0.06, f])[0];
            let at = tl.at(t);
            assert!(
                (at.shares[1] - d).abs() <= 1e-9 * d.max(1e-12),
                "f={f} t={t}: layer {} lag {d}",
                at.shares[1]
            );
            assert_eq!(at.shares[2] + at.shares[3], 0.0);
        }
    }
}

#[test]
fn shares_sum_to_one_and_radiation_reddens_then_darkens() {
    let s = base();
    let f = 1e-13;
    let t = 4.0 * GYR_S;
    let calm = TopLayer::new(&s, f, 0.0).expect("layer").at(t);
    let low = TopLayer::new(&s, f, 1e-5).expect("layer").at(t);
    let high = TopLayer::new(&s, f, 1e-1).expect("layer").at(t);
    for at in [calm, low, high] {
        let sum: f64 = at.shares.iter().sum();
        assert!((sum - 1.0).abs() < 1e-12, "{at:?}");
        assert!(at.shares.iter().all(|x| *x >= 0.0), "{at:?}");
    }
    assert_eq!(calm.shares[2] + calm.shares[3], 0.0);
    assert!(
        low.shares[2] > low.shares[3],
        "weak radiation leaves red: {low:?}"
    );
    assert!(
        high.shares[3] > high.shares[2],
        "strong radiation leaves dark: {high:?}"
    );
    // Red residue absorbs blue: the layer is redder than clean ice.
    let ratio = |a: &LayerAt| a.rgb[0] / a.rgb[2];
    assert!(ratio(&low) > ratio(&calm), "{low:?} vs {calm:?}");
}

/// The design's check (section 4.4): a tenth of a per cent by mass of
/// micron-sized dark grains in 40 µm ice takes the ice from near white to
/// about 0.8 at 550 nm, because small dark grains hide a share of the
/// surface far beyond their mass.
#[test]
fn a_little_fine_dark_dust_greys_ice() {
    let s = base();
    let mut ice = s
        .materials
        .iter()
        .find(|x| x.role == "ice")
        .unwrap()
        .clone();
    ice.grain_um = 40.0;
    let mut dust = s
        .materials
        .iter()
        .find(|x| x.role == "dust")
        .unwrap()
        .clone();
    dust.grain_um = 1.0;
    let (wi, wd) = (grain_albedos(&ice).unwrap(), grain_albedos(&dust).unwrap());
    let clean = mixed_reflectance(&[(1.0, &ice, wi)]);
    let dirty = mixed_reflectance(&[(0.999, &ice, wi), (0.001, &dust, wd)]);
    assert!(clean[1] > 0.9, "{clean:?}");
    assert!((0.75..=0.85).contains(&dirty[1]), "{dirty:?}");
}

#[test]
fn an_empty_pack_has_no_layer() {
    assert!(TopLayer::new(&TopLayerSettings::default(), 1e-13, 0.0).is_none());
}

/// PQ10c: a locked moon whose trailing face takes more energy and a
/// volcanic neighbour's sulphur is darker and redder there than on its
/// leading face; with even energy and no sulphur the faces are alike; the
/// base pack, with no sulphur material, counts none in the layer.
#[test]
fn the_plasma_paints_the_trailing_face() {
    // A pack that names a material to draw sulphur with (the base pack
    // does not yet: fudge register `pq10c-sulphur-not-drawn`).
    let mut s = base();
    s.materials.push(LayerMaterial {
        role: "sulphur".into(),
        row: "sulfur".into(),
        density_kg_m3: 2070.0,
        grain_um: 1.0,
        why: "test".into(),
    });
    let t = 1.0e15;
    let p = Plasma {
        trailing_w_m2: 3e-2,
        leading_w_m2: 1e-2,
        cold_ions_kg_m2_s: 1.8e-15,
        cold_ion_mass_u: 22.0,
        locked: true,
    };
    let tl = TopLayer::new(&s, 1e-13, 2e-2)
        .expect("layer")
        .with_plasma(Some(p));
    let (tr, ld) = (tl.at_place(t, Some(1.0)), tl.at_place(t, Some(-1.0)));
    assert!(tr.shares[4] > 0.0 && ld.shares[4] == 0.0, "{tr:?} {ld:?}");
    assert!(tr.rgb[1] < ld.rgb[1], "{tr:?} {ld:?}");
    assert!(
        tr.rgb[0] / tr.rgb[2] > ld.rgb[0] / ld.rgb[2],
        "{tr:?} {ld:?}"
    );
    let even = TopLayer::new(&s, 1e-13, 2e-2)
        .expect("layer")
        .with_plasma(Some(Plasma {
            trailing_w_m2: 2e-2,
            leading_w_m2: 2e-2,
            cold_ions_kg_m2_s: 0.0,
            ..p
        }));
    assert_eq!(even.at_place(t, Some(1.0)), even.at_place(t, Some(-1.0)));
    // A moon that turns gets the same everywhere.
    let turning = tl.clone().with_plasma(Some(Plasma { locked: false, ..p }));
    assert_eq!(
        turning.at_place(t, Some(1.0)),
        turning.at_place(t, Some(-1.0))
    );
}

/// Water ice with no carbon in it stays neutral at any dose (design
/// section 10): radiation colours only what carries organics.
#[test]
fn ice_with_no_carbon_stays_neutral() {
    let mut s = base();
    s.snow_organic_share = 0.0;
    let at = TopLayer::new(&s, 1e-13, 10.0).expect("layer").at(1e15);
    assert_eq!(at.shares[2] + at.shares[3], 0.0, "{at:?}");
}

#[test]
fn the_base_pack_draws_no_sulphur_yet() {
    let tl = TopLayer::new(&base(), 1e-13, 2e-2)
        .expect("layer")
        .with_plasma(Some(Plasma {
            trailing_w_m2: 3e-2,
            leading_w_m2: 1e-2,
            cold_ions_kg_m2_s: 1.8e-15,
            cold_ion_mass_u: 22.0,
            locked: true,
        }));
    let tr = tl.at_place(1.0e15, Some(1.0));
    assert_eq!(tr.shares[4], 0.0, "{tr:?}");
    // More energy on the trailing face turns more of the organics red.
    let ld = tl.at_place(1.0e15, Some(-1.0));
    assert!(
        tr.shares[2] + tr.shares[3] > ld.shares[2] + ld.shares[3],
        "{tr:?} {ld:?}"
    );
}

/// The table a map reads (KR5) gives the exact answer to within half the
/// tiles' own step of 0.001, for a locked moon under the plasma and
/// for a globe mean, at every age from clean ice to beyond the grid.
#[test]
fn the_maps_table_matches_the_exact_layer() {
    let p = Plasma {
        trailing_w_m2: 3e-2,
        leading_w_m2: 1e-2,
        cold_ions_kg_m2_s: 1.8e-15,
        cold_ion_mass_u: 22.0,
        locked: true,
    };
    for (fresh, plasma) in [(1e-13, Some(p)), (1e-15, None), (0.0, Some(p))] {
        let tl = TopLayer::new(&base(), fresh, 2e-2)
            .expect("layer")
            .with_plasma(plasma);
        let tab = tl.table();
        let mut worst: f64 = 0.0;
        for i in 0..=80 {
            let t = if i == 0 {
                0.0
            } else {
                1.0e5 * sse_core::math::pow(10.0, i as f64 * 0.1537)
            };
            for c in [-1.0, -0.77, -0.3, 0.0, 0.41, 0.93, 1.0] {
                let exact = tl.at_place(t, Some(c)).rgb;
                let read = tab.rgb(t, c);
                for k in 0..3 {
                    worst = worst.max((exact[k] - read[k]).abs());
                }
            }
        }
        assert!(worst < 5e-4, "fresh {fresh}: worst {worst}");
    }
}
