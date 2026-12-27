//! A giant's colour layer by layer: adding brightens over a bright floor; more
//! methane takes more red out of the deep air; a thick white deck hides the
//! blue air below it and a thin one lets it through; a deck sitting deeper
//! shows more blue gas above it.
use crate::column::{
    add, AirShape, Deck, GasLight, Haze, Material, Optics, Painter, CLOUD_G, HAZE_G,
};
use crate::table::LightTable;

fn eye() -> crate::table::Eye {
    LightTable::base().eye.expect("base light pack has the eye")
}

fn light() -> Vec<f64> {
    eye()
        .wavelengths_m()
        .iter()
        .map(|l| crate::planck(*l, 5772.0))
        .collect()
}

/// Hydrogen-helium air like Uranus's at 1 bar, 76 K.
fn air() -> AirShape {
    AirShape {
        p0_pa: 1.0e5,
        scale_height_m: 27_700.0,
        molecule_kg: 3.8e-27,
        gravity_m_s2: 8.7,
    }
}

/// Rayleigh as λ^-4 near hydrogen's (about 8e-32 m² at 550 nm per H2-He
/// molecule), and an absorber that only bites redward of 600 nm, rising to
/// the red: methane's shape and about its size (Karkoschka 1994: near
/// 1 per km-amagat, 3.7e-29 m² a molecule, at 727 nm), made up for the test.
fn gas(x: f64) -> GasLight {
    let wl = eye().wavelengths_m();
    let rayleigh_m2 = wl
        .iter()
        .map(|l| 8.0e-32 * sse_core::math::pow(550e-9 / l, 4.0))
        .collect();
    let absorb_m2 = wl
        .iter()
        .map(|l| {
            if *l > 600e-9 {
                x * 3.0e-29 * (l * 1e9 - 600.0) / 100.0
            } else {
                0.0
            }
        })
        .collect();
    GasLight {
        wavelengths_m: wl,
        rayleigh_m2,
        absorb_m2,
        pairs_m5: vec![],
        held: vec![],
    }
}

fn white() -> Material {
    Material::new(
        &Optics::Colour([0.97, 0.97, 0.97]),
        CLOUD_G,
        550.0,
        0.0,
        &eye().wavelengths_m(),
    )
    .unwrap()
    .0
}

fn painter(x: f64) -> Painter {
    Painter::new(&eye(), &light(), air(), gas(x), vec![white()]).unwrap()
}

fn deck(tau: f64, cover: f64, height_m: f64) -> Deck {
    Deck {
        material: 0,
        cover,
        optical_depth: tau,
        height_m,
        base_m: height_m,
        top_m: height_m,
    }
}

/// Colliding pairs dim a gap by the density squared: worked out here by hand
/// from the coefficient, against a gas that scatters nothing.
#[test]
fn colliding_pairs_count_by_density_squared() {
    let bare = |p0_pa: f64, k: f64| {
        let mut g = gas(0.0);
        g.rayleigh_m2 = vec![0.0; g.rayleigh_m2.len()];
        g.pairs_m5 = vec![k; g.rayleigh_m2.len()];
        let a = AirShape { p0_pa, ..air() };
        let n0 = p0_pa / (a.molecule_kg * a.gravity_m_s2 * a.scale_height_m);
        let tau = k * n0 * n0 * a.scale_height_m / 2.0;
        let mut p = Painter::new(&eye(), &light(), a, g, vec![white()]).unwrap();
        (p.gap(0.0, f64::INFINITY).unwrap()[0].1, tau)
    };
    let (thin, depth) = bare(1.0e5, 1.0e-57);
    let (thick, four) = bare(2.0e5, 1.0e-57);
    assert!((four / depth - 4.0).abs() < 1e-9 && depth > 0.05, "{depth}");
    assert!(bare(1.0e5, 0.0).0 > 0.999);
    assert!(
        (-sse_core::math::ln(thin) / depth - 1.0).abs() < 1e-9,
        "{thin} {depth}"
    );
    assert!(
        (-sse_core::math::ln(thick) / four - 1.0).abs() < 1e-9,
        "{thick} {four}"
    );
}

#[test]
fn adding_brightens_over_a_bright_floor() {
    // A thin cloud over a bright floor sends back more than either alone.
    let r = add(0.3, 0.6, 0.5).unwrap();
    assert!(
        (r - 0.3 - 0.36 * 0.5 / 0.85).abs() < 1e-12 && r > 0.5,
        "{r}"
    );
    assert_eq!(add(1.0, 0.0, 1.0).unwrap(), 1.0);
}

#[test]
fn more_methane_takes_more_red_from_the_deep_air() {
    let lo = painter(1e-3).seen_rgb(&[], &[]).unwrap();
    let hi = painter(3e-2).seen_rgb(&[], &[]).unwrap();
    assert!(lo[2] > lo[0], "clear deep air scatters blue: {lo:?}");
    assert!(
        hi[0] / hi[2] < lo[0] / lo[2],
        "more methane, less red: {lo:?} {hi:?}"
    );
}

#[test]
fn a_thick_white_deck_hides_the_blue_and_a_thin_one_lets_it_through() {
    // Little methane over the deck, as above a giant's methane cloud where
    // the cold has taken most of it out.
    let mut p = painter(2e-4);
    let thick = p.seen_rgb(&[deck(30.0, 1.0, 0.0)], &[]).unwrap();
    let thin = p.seen_rgb(&[deck(0.5, 1.0, 0.0)], &[]).unwrap();
    let blue = |c: [f64; 3]| c[2] / c[0];
    assert!(blue(thin) > blue(thick), "thin {thin:?} thick {thick:?}");
    assert!(thick[0] > 0.6, "a thick white deck is bright: {thick:?}");
}

#[test]
fn a_deeper_deck_shows_more_blue_gas_above_it() {
    let mut p = painter(2.3e-2);
    let high = p.seen_rgb(&[deck(10.0, 1.0, 20_000.0)], &[]).unwrap();
    let deep = p.seen_rgb(&[deck(10.0, 1.0, -80_000.0)], &[]).unwrap();
    assert!(
        deep[2] / deep[0] > high[2] / high[0],
        "deep {deep:?} high {high:?}"
    );
}

#[test]
fn a_red_haze_on_top_reddens() {
    let wl = eye().wavelengths_m();
    let red = Material::new(&Optics::Colour([0.8, 0.45, 0.3]), HAZE_G, 1000.0, 1.5, &wl)
        .unwrap()
        .0;
    let mut p = Painter::new(&eye(), &light(), air(), gas(2e-3), vec![white(), red]).unwrap();
    let bare = p.seen_rgb(&[deck(10.0, 1.0, 0.0)], &[]).unwrap();
    let hazed = p
        .seen_rgb(
            &[deck(10.0, 1.0, 0.0)],
            &[Haze {
                material: 1,
                optical_depth: 1.0,
                height_m: None,
                half_m: 0.0,
            }],
        )
        .unwrap();
    assert!(
        hazed[2] / hazed[0] < bare[2] / bare[0],
        "bare {bare:?} hazed {hazed:?}"
    );
    // The same ask twice gives the same colour, bit for bit.
    assert_eq!(
        hazed,
        p.seen_rgb(
            &[deck(10.0, 1.0, 0.0)],
            &[Haze {
                material: 1,
                optical_depth: 1.0,
                height_m: None,
                half_m: 0.0,
            }]
        )
        .unwrap()
    );
}

#[test]
fn a_haze_inside_a_cloud_is_mixed_through_the_part_it_shares() {
    let wl = eye().wavelengths_m();
    let red = Material::new(&Optics::Colour([0.8, 0.45, 0.3]), HAZE_G, 1000.0, 1.5, &wl)
        .unwrap()
        .0;
    let mut p = Painter::new(&eye(), &light(), air(), gas(2e-3), vec![white(), red]).unwrap();
    let cloud = Deck {
        material: 0,
        cover: 1.0,
        optical_depth: 10.0,
        height_m: 5_000.0,
        base_m: 0.0,
        top_m: 10_000.0,
    };
    let haze = |z: Option<f64>, half: f64| Haze {
        material: 1,
        optical_depth: 0.3,
        height_m: z,
        half_m: half,
    };
    let bare = p.reflectance(std::slice::from_ref(&cloud), &[]).unwrap();
    let inside = p
        .reflectance(
            std::slice::from_ref(&cloud),
            &[haze(Some(8_000.0), 1_500.0)],
        )
        .unwrap();
    let above = p
        .reflectance(
            std::slice::from_ref(&cloud),
            &[haze(Some(20_000.0), 1_500.0)],
        )
        .unwrap();
    let blue = wl.len() / 8;
    // Mixed in, the haze still takes the blue the cloud sends back; it is not lost or counted twice.
    assert!(
        inside[blue] < bare[blue],
        "bare {} inside {}",
        bare[blue],
        inside[blue]
    );
    // A haze above every cloud is a layer at its height, not a mixture: it differs from one inside.
    assert!(inside[blue] != above[blue]);
    let twice = p
        .reflectance(
            std::slice::from_ref(&cloud),
            &[haze(Some(8_000.0), 1_500.0)],
        )
        .unwrap();
    assert_eq!(inside, twice, "the same ask twice, bit for bit");
}
