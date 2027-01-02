//! W7c part 1: land and sea columns in each band.

use crate::*;
use serde::Deserialize;

#[derive(Deserialize)]
struct Fx {
    conditions: Conditions,
}
#[derive(Deserialize)]
struct Fxs {
    worlds: Vec<Fx>,
}

fn world(label: &str) -> Conditions {
    let f: Fxs =
        serde_json::from_str(include_str!("../../../tests/fixtures/weather/worlds.json")).unwrap();
    f.worlds
        .into_iter()
        .find(|w| w.conditions.label == label)
        .unwrap()
        .conditions
}

/// Earth's land fraction in 10° strips, south to north (approximate,
/// read off zonal land-fraction charts; a test input, not physics).
const EARTH_LAND: [f64; 18] = [
    1.0, 0.75, 0.10, 0.02, 0.03, 0.11, 0.23, 0.22, 0.24, 0.23, 0.26, 0.37, 0.43, 0.53, 0.57, 0.71,
    0.33, 0.07,
];

/// Coasts a line round the middle of each strip crosses, south to north, counted on Earth's real heights at 2 degrees.
const EARTH_COASTS: [f64; 18] = [
    2.3, 5.8, 4.0, 1.2, 4.0, 5.3, 7.8, 9.2, 11.1, 11.7, 8.8, 13.2, 10.0, 16.1, 13.5, 12.9, 10.5,
    1.9,
];

pub(crate) fn earth() -> Conditions {
    let mut e = world("Earth");
    e.land_by_lat = EARTH_LAND.to_vec();
    e.coasts_by_lat = EARTH_COASTS.to_vec();
    e
}

fn range(r: (f64, f64)) -> f64 {
    r.1 - r.0
}

#[test]
fn interiors_swing_more_than_seas_and_the_north_more_than_the_south() {
    let cs = base_settings();
    let c = orbit(&cs, &earth(), 4500.0);
    assert_eq!(c.land.len(), c.lat_deg.len());
    for lat in [42.5, 52.5, 62.5] {
        let (l, s) = (range(c.land_range_at(lat)), range(c.sea_range_at(lat)));
        assert!(l > 2.5 * s, "at {lat}°: land {l:.1} K, sea {s:.1} K");
    }
    // Observed (zonal means of land and of sea near 50° N): land about 30 to
    // 35 K, sea about 8 to 10 K.
    let (l, s) = (range(c.land_range_at(52.5)), range(c.sea_range_at(52.5)));
    assert!(
        (20.0..45.0).contains(&l) && (4.0..15.0).contains(&s),
        "land {l:.1}, sea {s:.1}"
    );
    // The land-rich north's bands swing far more than the sea-girt south's.
    let band = |lat: f64| c.lerp(&c.t_max_k, lat) - c.lerp(&c.t_min_k, lat);
    assert!(
        band(50.0) > 2.0 * band(-50.0),
        "{} vs {}",
        band(50.0),
        band(-50.0)
    );
    assert!(c
        .why
        .iter()
        .any(|w| w.contains("Land and sea warm at their own pace")));
}

#[test]
fn the_band_is_its_land_and_its_sea() {
    let cs = base_settings();
    let c = orbit(&cs, &earth(), 4500.0);
    for s in &c.seasons {
        for j in 0..c.lat_deg.len() {
            let f = c.land[j];
            let mix = f * s.t_land_k[j] + (1.0 - f) * s.t_sea_k[j];
            assert!((mix - s.t_k[j]).abs() < 1e-9, "band {j}");
        }
    }
    // The model moves heat; it does not change how warm the world is.
    let mean = c.mean_of(&c.t_k);
    assert!((mean - c.conditions.t_surface_k).abs() < 1.0, "{mean}");
}

#[test]
fn more_coasts_couple_land_and_sea_more_tightly() {
    let cs = base_settings();
    let mut e = earth();
    e.coasts_by_lat = vec![];
    let two = orbit(&cs, &e, 4500.0);
    e.coasts_by_lat = vec![6.0; 18];
    let six = orbit(&cs, &e, 4500.0);
    let gap = |c: &Climate| range(c.land_range_at(52.5)) - range(c.sea_range_at(52.5));
    assert!(gap(&six) < gap(&two), "{} vs {}", gap(&six), gap(&two));
}

#[test]
fn strips_are_resampled_onto_the_bands() {
    let cs = base_settings();
    let a = orbit(&cs, &earth(), 4500.0);
    let mut e = world("Earth");
    e.land_by_lat = EARTH_LAND.iter().flat_map(|x| [*x, *x]).collect();
    e.coasts_by_lat = EARTH_COASTS.to_vec();
    let b = orbit(&cs, &e, 4500.0);
    assert_eq!(a.land, b.land);
    assert_eq!(a.t_k, b.t_k);
}

#[test]
fn worlds_without_both_keep_one_column() {
    let cs = base_settings();
    // No surface liquid: one column, as before W7c.
    for label in ["Mars", "Venus", "Moon"] {
        let c = orbit(&cs, &world(label), 4500.0);
        assert!(c.land.is_empty() && c.annual.t_land_k.is_empty(), "{label}");
        assert_eq!(c.t_land_at(30.0), c.t_at(30.0));
    }
    // A water world: every band all sea, the land column tied to it.
    let mut w = world("Earth");
    w.land_by_lat = vec![0.0; 18];
    let c = orbit(&cs, &w, 4500.0);
    for s in &c.seasons {
        assert_eq!(s.t_land_k, s.t_sea_k);
    }
    assert!(range(c.sea_range_at(50.0)) < 15.0);
}

/// SE1: more coasts bring land closer to its sea only as far as the air can carry it: with coasts without number the
/// land still takes no more than the air takes from the ground, so a broken coast can never make a sea of the land.
#[test]
fn coasts_without_number_never_carry_more_than_the_air_can() {
    let cs = base_settings();
    let mut e = earth();
    let j = crate::ebm::band_land(&cs, &e).len() * 14 / 18;
    let at = |e: &Conditions| crate::ebm::land_sea_coupling(&cs, e)[j];
    e.coasts_by_lat = vec![2.0; 18];
    let one = at(&e);
    e.coasts_by_lat = vec![20.0; 18];
    let many = at(&e);
    e.coasts_by_lat = vec![2.0e4; 18];
    let all = at(&e);
    let ground = crate::saltation::air_density_of(&e, e.t_surface_k)
        * crate::air_heat::air_cp(&cs, &e, e.t_surface_k)
        * cs.land_sea.land_exchange_m_s
        + crate::ebm::coefficients(&cs, &e).1;
    assert!(one < many && many < all, "{one} {many} {all}");
    // Land and sea finer than the air's reach share one air, the sea's part of it the sea's share of the band.
    let sea = 1.0 - crate::ebm::band_land(&cs, &e)[j];
    assert!(
        (all / (ground * sea) - 1.0).abs() < 0.02,
        "{all} {ground} {sea}"
    );
}

/// SE1: the sea under polar ice goes as cold as the ice over it. Real: the central Arctic's air is about -30 C in
/// January and near freezing in July (Rigor et al. 2000), the open North Atlantic's stays within a few degrees.
#[test]
fn a_frozen_sea_goes_as_cold_as_its_ice() {
    let cs = base_settings();
    let c = orbit(&cs, &earth(), 4500.0);
    let (cold, warm) = c.sea_range_at(87.5);
    assert!((233.0..253.0).contains(&cold), "winter {cold}");
    assert!((268.0..276.0).contains(&warm), "summer {warm}");
    let (cold, warm) = c.sea_range_at(47.5);
    assert!(warm - cold < 14.0, "{cold} {warm}");
}

/// SE1: the sea's currents keep their heat finite where a step of the climate is longer than they need to even out
/// the sea (Titan: a year of 29 of Earth's, a fiftieth of the ground under methane).
#[test]
fn small_seas_with_long_years_stay_near_their_worlds_temperature() {
    let cs = base_settings();
    let c = orbit(&cs, &world("Titan"), 4500.0);
    for s in &c.seasons {
        for t in s.t_k.iter().chain(&s.t_sea_k).chain(&s.t_land_k) {
            assert!((t - 94.0).abs() < 3.0, "{t}");
        }
    }
}
