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
