//! VG1 checks: colour comes from the light, not from a list.

use crate::pigments::*;
use crate::scenario::{biospheres, europa_biosphere as europa, pigment_params};
use sse_core::{sheet, Address, Seed};
use std::collections::BTreeMap;

fn sun(w_m2: f64) -> GroundLight {
    GroundLight::new(sheet::T_SUN, w_m2, None, "test")
}

fn at<'a>(r: &'a [Ranked], id: &str) -> &'a Ranked {
    r.iter().find(|x| x.id == id).unwrap()
}

#[test]
fn light_counts_photons_not_watts() {
    let l = sun(1000.0);
    // Sunlight carries about 4.6 µmol of 400 to 700 nm photons per joule of
    // that light (McCree 1972), so 1000 W/m² gives about 2.1e21 of them
    // (a black body's share, 37 to 39%, against measured sunlight's 45%).
    let par: f64 = (0..GRID_N)
        .filter(|i| (400.0..700.0).contains(&grid_nm(*i)))
        .map(|i| l.photons[i] * GRID_STEP_NM)
        .sum();
    assert!((0.95e21..1.15e21).contains(&(par / 1.0)), "{par:e}");
    assert!((0.33..0.42).contains(&l.par_share), "{}", l.par_share);
    let peak = l.peak_nm();
    assert!((600.0..680.0).contains(&peak), "{peak}");
}

#[test]
fn under_a_sun_the_greediest_pigment_loses_and_chlorophyll_leads_with_the_best() {
    let p = pigment_params();
    let r = rank(&p, &sun(sheet::S_SUN));
    assert_eq!(r.last().unwrap().id, "melanin");
    assert!(at(&r, "melanin").captured > 2.0 * at(&r, "chlorophyll").captured);
    let chl = at(&r, "chlorophyll");
    assert!(chl.score > 0.7 * r[0].score, "{r:#?}");
    assert_eq!(chl.word, "green");
    assert!((r.iter().map(|x| x.chance).sum::<f64>() - 1.0).abs() < 1e-12);
    // A stand of it: green about a tenth, as crops measure, red and blue well under.
    assert!((0.06..0.13).contains(&chl.rgb[1]), "{:?}", chl.rgb);
    assert!(
        chl.rgb[0] < 0.6 * chl.rgb[1] && chl.rgb[2] < 0.6 * chl.rgb[1],
        "{:?}",
        chl.rgb
    );
}

#[test]
fn a_dim_red_star_makes_life_black() {
    let p = pigment_params();
    let r = rank(&p, &GroundLight::new(2800.0, 60.0, None, "test"));
    assert_eq!(r[0].id, "melanin");
    assert_eq!(r[0].word, "black");
    assert!(r[0].chance > 0.9, "{r:#?}");
}

#[test]
fn no_light_no_colour() {
    let p = pigment_params();
    assert!(rank(&p, &sun(0.0)).is_empty());
    let b = europa();
    assert_eq!(b.traits.producer_colour, None);
    assert!(b.traits.colour_options.is_empty());
    assert!(b.traits.lineage_colours.is_empty());
}

#[test]
fn air_that_takes_the_blue_moves_the_ranking() {
    let p = pigment_params();
    let red_air: Vec<f64> = (0..GRID_N)
        .map(|i| if grid_nm(i) < 540.0 { 0.01 } else { 1.0 })
        .collect();
    let clear = rank(&p, &sun(600.0));
    let hazy = rank(
        &p,
        &GroundLight::new(sheet::T_SUN, 600.0, Some(&red_air), "test"),
    );
    // Carotenes take only blue: under air that holds the blue back they starve.
    assert!(at(&hazy, "carotenes").captured < 0.5 * at(&clear, "carotenes").captured);
    assert_ne!(clear[0].id, hazy[0].id);
}

#[test]
fn each_lineage_draws_its_own_and_a_pin_moves_only_its_own() {
    let p = pigment_params();
    let r = rank(&p, &sun(900.0));
    let body = Address::universe("vg1").unwrap();
    let all = |pins: &BTreeMap<String, String>, s: &str| {
        lineages(&p, &r, pins, (true, true, true), Seed::from_text(s), &body).unwrap()
    };
    let none = BTreeMap::new();
    let pin: BTreeMap<String, String> = [("flora".to_string(), "chlorophyll".to_string())].into();
    let mut seen = std::collections::BTreeSet::new();
    for i in 0..60 {
        let s = format!("w{i}");
        let (a, b) = (all(&none, &s), all(&pin, &s));
        assert_eq!(a.len(), 4);
        assert_eq!((&a[0], &a[2], &a[3]), (&b[0], &b[2], &b[3]));
        assert_eq!(b[1].pigment.as_deref(), Some("chlorophyll"));
        assert!(b[1].pinned && !a[1].pinned);
        // Rotters do not feed on light: no pigment.
        assert_eq!(a[3].pigment, None);
        seen.insert(a[1].word.clone());
    }
    assert!(seen.len() >= 3, "{seen:?}");
}

#[test]
fn earth_today_has_land_lineages_and_rotters() {
    let b = biospheres().remove(0).1;
    let l: Vec<&str> = b
        .traits
        .lineage_colours
        .iter()
        .map(|c| c.lineage.as_str())
        .collect();
    assert_eq!(l, ["mat", "flora", "second", "fungal"]);
}
