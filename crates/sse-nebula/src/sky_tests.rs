use crate::sky::*;
use crate::*;

fn seed() -> Seed {
    Seed::from_text("sky-nebula-tests")
}

/// A late O dwarf (37,000 K, 8 solar radii), born at 0, living 6 Myr.
fn o_star() -> HotStar {
    HotStar {
        address: "u:t/sys:1/star:0".into(),
        teff_k: 37_000.0,
        radius_m: 8.0 * 6.957e8,
        born_s: 0.0,
        dies_s: 6e6 * YEAR_S,
    }
}

/// A mid B dwarf (15,000 K, 3 solar radii): too cool for much glow.
fn b_star() -> HotStar {
    HotStar {
        address: "u:t/sys:2/star:0".into(),
        teff_k: 15_000.0,
        radius_m: 3.0 * 6.957e8,
        born_s: 0.0,
        dies_s: 100e6 * YEAR_S,
    }
}

fn input(stars: Vec<HotStar>) -> RegionInput {
    RegionInput {
        address: "u:t/sys:1/nebula:0".into(),
        cluster_msun: 1000.0,
        stars,
        ambient_h_m3: 1.0e6,
        gas_per_av_msun_pc2: 24.0,
    }
}

#[test]
fn spitzer_starts_at_stromgren_and_grows_as_four_sevenths() {
    let r_s = 1e16;
    let spitzer = |t: f64| sse_physics::run("sse.nebula.spitzer_radius", &[r_s, t]).unwrap()[0];
    assert_eq!(spitzer(0.0), r_s);
    let a = spitzer(1e14);
    let b = spitzer(2e14);
    // Long after the start, doubling the age multiplies the radius by 2^(4/7).
    let k = b / a;
    assert!((k - m::pow(2.0, 4.0 / 7.0)).abs() < 0.01, "{k}");
}

#[test]
fn a_new_region_is_its_stromgren_sphere_in_the_clump() {
    let set = RegionSettings::default();
    let r = region(&seed(), &input(vec![o_star()]), &set, 1.0)
        .unwrap()
        .unwrap();
    assert_eq!(r.phase, "embedded");
    let want = crate::stromgren_m(r.q_s, set.clump_h_m3).unwrap();
    assert!((r.glow_radius_m / want - 1.0).abs() < 1e-3);
    // A late O star in 10³ cm⁻³ gas ionises under a parsec.
    assert!(r.glow_radius_m / PC_M < 1.0, "{}", r.glow_radius_m / PC_M);
}

#[test]
fn the_glow_breaks_out_and_thins_to_the_gas_round_it() {
    let set = RegionSettings::default();
    let p = input(vec![o_star()]);
    let young = region(&seed(), &p, &set, 0.1e6 * YEAR_S).unwrap().unwrap();
    let old = region(&seed(), &p, &set, 4e6 * YEAR_S).unwrap().unwrap();
    assert_eq!(young.phase, "embedded");
    assert_eq!(old.phase, "broken out");
    assert_eq!(old.glow_h_m3, p.ambient_h_m3);
    assert!(old.glow_radius_m > 10.0 * young.glow_radius_m);
    // The swept dust thins as the shell spreads.
    assert!(old.shell_a_v < young.shell_a_v);
    // The whole cloud is in the shell after break-out: 5,000 solar masses
    // (1,000 at 20 per cent efficiency).
    assert!((old.shell_mass_kg / MSUN_KG - 5000.0).abs() < 1.0);
}

#[test]
fn the_dust_clears_after_ten_million_years() {
    let set = RegionSettings::default();
    // The B star lives on, but its birth gas has gone: no haze, no region.
    let p = input(vec![b_star()]);
    assert!(region(&seed(), &p, &set, 9e6 * YEAR_S).unwrap().is_some());
    assert!(region(&seed(), &p, &set, 11e6 * YEAR_S).unwrap().is_none());
}

#[test]
fn it_goes_dark_when_its_stars_die() {
    let set = RegionSettings::default();
    let p = input(vec![o_star()]);
    assert!(region(&seed(), &p, &set, 6e6 * YEAR_S).unwrap().is_none());
    assert!(region(&seed(), &p, &set, -1.0).unwrap().is_none());
}

#[test]
fn a_cool_star_gives_only_blue_haze() {
    let set = RegionSettings::default();
    let r = region(&seed(), &input(vec![b_star()]), &set, 0.5e6 * YEAR_S)
        .unwrap()
        .unwrap();
    assert_eq!(r.phase, "reflection");
    assert_eq!(r.glow_radius_m, 0.0);
    let eye = EyeGrid::new().unwrap();
    let seen = region_seen(&r, &set, &eye, 400.0 * PC_M, 0.0);
    assert!(seen.glow.is_none());
    let haze = seen.haze.unwrap();
    // Dust scatters blue best: the haze is bluer than it is red.
    assert!(haze.rgb[2] > haze.rgb[0], "{:?}", haze.rgb);
}

#[test]
fn dust_in_front_dims_and_reddens_the_glow() {
    let set = RegionSettings::default();
    let r = region(&seed(), &input(vec![o_star()]), &set, 4e6 * YEAR_S)
        .unwrap()
        .unwrap();
    let eye = EyeGrid::new().unwrap();
    let clear_all = region_seen(&r, &set, &eye, 1000.0 * PC_M, 0.0);
    let dusty_all = region_seen(&r, &set, &eye, 1000.0 * PC_M, 2.0);
    let (clear, dusty) = (clear_all.glow.unwrap(), dusty_all.glow.unwrap());
    // To the eye a hot star's glow is teal-white: doubly ionised oxygen at
    // 501 nm sits where the eye is most sensitive, and outshines red Hα.
    assert!(clear.rgb[1] > clear.rgb[0], "{:?}", clear.rgb);
    // Dust takes more blue than red.
    assert!(dusty.rgb[0] / dusty.rgb[2] > clear.rgb[0] / clear.rgb[2]);
    // Two magnitudes of V dust dim the glow by about that (its eye light is
    // mostly near V).
    let dim = dusty.mag - clear.mag;
    assert!(dim > 1.6 && dim < 2.4, "{dim}");
    // A colour camera counts light by its energy: hydrogen's red line shows,
    // so the camera's glow is redder than the eye's.
    let cam = clear_all.glow_camera.unwrap();
    assert!(
        cam.rgb[0] / cam.rgb[1] > clear.rgb[0] / clear.rgb[1].max(1e-9),
        "{:?} {:?}",
        cam.rgb,
        clear.rgb
    );
}

#[test]
fn the_same_stars_give_the_same_region() {
    let set = RegionSettings::default();
    let p = input(vec![o_star(), b_star()]);
    let a = region(&seed(), &p, &set, 2e6 * YEAR_S).unwrap();
    let b = region(&seed(), &p, &set, 2e6 * YEAR_S).unwrap();
    assert_eq!(a, b);
}

// ── Y5n3: remnant light ─────────────────────────────────────────────────

fn blast(n_h: f64) -> SnrInput {
    SnrInput {
        address: "u:t/sys:1/star:0/nebula:0".into(),
        star: "u:t/sys:1/star:0".into(),
        exploded_at_s: 0.0,
        core_collapse: true,
        energy_j: 1e44,
        ejecta_kg: 5.0 * MSUN_KG,
        ambient_h_m3: n_h,
        remnant: None,
    }
}

#[test]
fn a_remnant_is_dark_until_its_shock_turns_radiative_then_glows_red() {
    use crate::sky_deaths::{radiative_from_s, remnant_light, RADIATIVE};
    let p = blast(1e6);
    let seed = Seed::from_text("y5n3");
    let s = SnrSettings::default();
    let on = radiative_from_s(&p).unwrap();
    // Cioffi et al. 1988: about 1.3 × 10⁴ years into 1 hydrogen per cm³.
    assert!((on / YEAR_S - 1.33e4).abs() < 200.0, "{}", on / YEAR_S);
    let young = supernova_remnant(&seed, &p, &s, 0.5 * on).unwrap().unwrap();
    assert!(remnant_light(&young).unwrap().lines.is_empty());
    let old = supernova_remnant(&seed, &p, &s, 3.0 * on).unwrap().unwrap();
    assert_eq!(old.phase, RADIATIVE);
    let light = remnant_light(&old).unwrap();
    let power = |id: &str| light.lines.iter().find(|l| l.line == id).unwrap().power_w;
    // Hβ is the block's flux over the whole front, Hα the case B ratio.
    let f = &old.shells[0];
    let per_m2 = sse_physics::run("sse.nebula.shock_hbeta", &[f.speed_m_s, 1e6]).unwrap()[0];
    let face = 4.0 * m::PI * f.radius_m * f.radius_m;
    assert!((power("hb") / (per_m2 * face) - 1.0).abs() < 1e-12);
    assert!((power("ha") / power("hb") - HA_OVER_HB).abs() < 1e-12);
}

#[test]
fn a_remnants_bound_holds_from_its_age_on() {
    use crate::sky_deaths::{remnant_bound_w, remnant_light};
    let p = blast(3e5);
    let seed = Seed::from_text("y5n3");
    let s = SnrSettings::default();
    for start_yr in [1e3, 3e4, 2e5] {
        let (bound, _) = remnant_bound_w(&p, start_yr * YEAR_S).unwrap();
        for k in 0..40 {
            let t = start_yr * YEAR_S * m::pow(10.0, 0.1 * k as f64);
            let Some(d) = supernova_remnant(&seed, &p, &s, t).unwrap() else {
                continue;
            };
            let l = crate::sky::lines_bound_w(&remnant_light(&d).unwrap());
            assert!(l <= bound * (1.0 + 1e-9), "{start_yr} yr: {l} > {bound}");
        }
    }
}

#[test]
fn bound_densities_span_the_range_a_quarter_decade_apart() {
    let d = crate::sky_deaths::bound_densities(1e4, 1e6);
    assert_eq!(d.first(), Some(&1e6));
    assert_eq!(d.last(), Some(&1e4));
    assert_eq!(d.len(), 9);
    assert!(crate::sky_deaths::bound_densities(1.0, 0.0).is_empty());
}
