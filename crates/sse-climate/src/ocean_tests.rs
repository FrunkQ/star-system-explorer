//! OC1: heat carried by the surface liquid's currents.

use crate::ocean::{boundary_weight, shelf_gain};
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

/// Earth's land fraction in 10° strips, south to north (as land_sea_tests:
/// read off zonal land-fraction charts; a test input, not physics).
const EARTH_LAND: [f64; 18] = [
    1.0, 0.75, 0.10, 0.02, 0.03, 0.11, 0.23, 0.22, 0.24, 0.23, 0.26, 0.37, 0.43, 0.53, 0.57, 0.71,
    0.33, 0.07,
];

fn earth() -> Conditions {
    let mut e = world("Earth");
    e.land_by_lat = EARTH_LAND.to_vec();
    e
}

fn year_heat(c: &Climate, k: usize) -> f64 {
    c.seasons.iter().map(|s| s.ocean_w[k]).sum::<f64>() / c.seasons.len() as f64
}

fn winter_sea(c: &Climate, lat: f64) -> f64 {
    let j = c
        .lat_deg
        .iter()
        .position(|l| (*l - lat).abs() < 1e-9)
        .unwrap();
    c.seasons
        .iter()
        .map(|s| s.t_sea_k[j])
        .fold(f64::INFINITY, f64::min)
}

#[test]
fn earth_s_sea_carries_heat_poleward_in_both_hemispheres() {
    let cs = base_settings();
    let c = orbit(&cs, &earth(), 4500.0);
    let g = c.ocean.as_ref().expect("Earth has gyres");
    let at = |lat: f64| {
        let k = g
            .lat_deg
            .iter()
            .position(|l| (*l - lat).abs() < 1e-9)
            .unwrap();
        year_heat(&c, k)
    };
    // Measured ocean heat transport (Trenberth and Caron 2001): about 0.5 to
    // 1 PW northward at 40 to 50° N, falling toward the pole, so the sea
    // gains heat all the way north; southward in the south. Absolute
    // bounds, generous to a zonal model.
    for (lat, lo, hi) in [(40.0, 0.2, 1.5), (50.0, 0.2, 1.5), (-40.0, -1.5, -0.2)] {
        let h = at(lat) / 1e15;
        assert!((lo..hi).contains(&h), "{lat}°: {h:.2} PW");
    }
    assert!(
        at(50.0) > at(60.0) && at(60.0) > at(70.0) && at(70.0) > at(80.0),
        "the sea converges heat north of 50° N"
    );
    assert!(at(85.0).abs() < 0.2e15);
    assert!(c
        .why
        .iter()
        .any(|w| w.contains("The sea's currents carry heat poleward")));
}

#[test]
fn the_easterlies_overturning_carries_the_tropics_heat_when_switched_on() {
    let mut cs = base_settings();
    cs.ocean.as_mut().unwrap().easterly_overturning = true;
    let c = orbit(&cs, &earth(), 4500.0);
    let g = c.ocean.as_ref().unwrap();
    let k = |lat: f64| {
        g.lat_deg
            .iter()
            .position(|l| (*l - lat).abs() < 1e-9)
            .unwrap()
    };
    // Held (2001): the wind-driven cells carry most of the tropical ocean's
    // 1.5 to 2 PW (Trenberth and Caron 2001).
    assert!(g.ekman_m3_s[k(15.0)] > 0.0 && g.ekman_m3_s[k(-15.0)] < 0.0);
    let h = year_heat(&c, k(15.0)) / 1e15;
    assert!((0.6..2.5).contains(&h), "15° N {h:.2} PW");
    // Under the westerlies the overturning is left to the eddies.
    assert_eq!(g.ekman_m3_s[k(45.0)], 0.0);
}

#[test]
fn currents_warm_the_high_latitude_sea_and_cool_the_tropical_one() {
    let on = base_settings();
    let mut off = base_settings();
    off.ocean = None;
    let (a, b) = (orbit(&on, &earth(), 4500.0), orbit(&off, &earth(), 4500.0));
    // Without currents the sea at 57.5° N falls to about −7 °C in late winter
    // (real: about +3 °C zonally); with them it stays well above that.
    let (w_on, w_off) = (winter_sea(&a, 57.5), winter_sea(&b, 57.5));
    assert!(
        w_on > w_off + 2.0,
        "57.5° N winter sea {w_on:.1} K against {w_off:.1} K"
    );
    assert!(winter_sea(&a, -57.5) > winter_sea(&b, -57.5) + 3.0);
    let j = a
        .lat_deg
        .iter()
        .position(|l| (*l - 62.5).abs() < 1e-9)
        .unwrap();
    assert!(
        a.annual.t_sea_k[j] > b.annual.t_sea_k[j] + 3.0,
        "62.5° N sea over the year"
    );
    let n = a.lat_deg.len();
    assert!(
        a.t_k[n / 2] < b.t_k[n / 2] - 1.0,
        "the tropics give up heat"
    );
    // Not one band's sea above 31 °C or the poles warmer than the tropics.
    assert!(a.t_k[n / 2] > a.t_k[n - 1] + 25.0 && a.t_k[n / 2] > a.t_k[0] + 25.0);
}

#[test]
fn the_currents_move_heat_and_make_none() {
    let cs = base_settings();
    let c = earth();
    let g = ocean::layout(&cs, &c).unwrap();
    let cl = orbit(&cs, &c, 4500.0);
    for s in &cl.seasons {
        let src = g.sources(&s.ocean_w);
        let total: f64 = src.iter().zip(&g.band_sea_m2).map(|(q, a)| q * a).sum();
        let scale: f64 = s.ocean_w.iter().map(|x| x.abs()).sum();
        assert!(total.abs() < 1e-9 * scale, "net {total} W");
    }
}

#[test]
fn gyres_need_coasts_and_turn_with_the_spin() {
    let cs = base_settings();
    // A sea round the whole circle at every latitude: no boundary closes a gyre.
    let mut c = earth();
    c.coasts_by_lat = vec![0.0; 18];
    let g = ocean::layout(&cs, &c).unwrap();
    assert!(g.gyre_m3_s.iter().all(|x| *x == 0.0));
    assert!(g.eddy_w_k.iter().any(|x| *x > 0.0), "eddies need no coasts");
    // A backward spin flips the wind and the Coriolis force together: the
    // same interior flow, with the boundary currents on the other coast.
    let fwd = ocean::layout(&cs, &earth()).unwrap();
    let mut b = earth();
    b.rotation_hours = -b.rotation_hours;
    let back = ocean::layout(&cs, &b).unwrap();
    assert_eq!((fwd.west_side, back.west_side), (1.0, -1.0));
    for (x, y) in fwd.gyre_m3_s.iter().zip(&back.gyre_m3_s) {
        assert!((x - y).abs() <= 1e-6 * x.abs().max(1.0), "{x} {y}");
    }
    // The Gulf Stream's gyre: the subtropical interior runs south, so its
    // boundary current runs north warm; the subpolar one the other way.
    let k = |lat: f64| {
        fwd.lat_deg
            .iter()
            .position(|l| (*l - lat).abs() < 1e-9)
            .unwrap()
    };
    assert!(fwd.gyre_m3_s[k(35.0)] < 0.0 && fwd.gyre_m3_s[k(60.0)] > 0.0);
    let cl = orbit(&cs, &earth(), 4500.0);
    assert!(cl.annual.current_k[k(35.0)] > 2.0, "warm Gulf Stream");
    // The Labrador Current off Newfoundland. Further north this fixture's
    // subpolar sea is ice in winter, its water at the freezing point on both
    // sides (no overturning yet to keep it open: OC1-gaps).
    assert!(cl.annual.current_k[k(50.0)] < -2.0, "cold Labrador Current");
}

#[test]
fn no_ocean_on_a_world_without_a_sea_or_without_land() {
    let cs = base_settings();
    assert!(ocean::layout(&cs, &world("Mars")).is_none());
    let mut aqua = world("Earth");
    aqua.ocean_fraction = 1.0;
    aqua.land_by_lat = vec![];
    assert!(ocean::layout(&cs, &aqua).is_none());
}

#[test]
fn the_basin_keeps_its_mean_and_shallow_seas_swing_more() {
    for (basin, width) in [(5.0e6, 3.0e5), (1.0e6, 3.0e5), (2.0e5, 3.0e5)] {
        let n = 2000;
        let mean: f64 = (0..n)
            .map(|i| boundary_weight((i as f64 + 0.5) / n as f64 * basin, basin, width))
            .sum::<f64>()
            / n as f64;
        assert!(mean.abs() < 2e-3, "basin {basin}: mean {mean}");
    }
    assert!(boundary_weight(0.0, 5.0e6, 3.0e5) > 0.9);
    assert!(boundary_weight(3.0e6, 5.0e6, 3.0e5) < 0.0);
    let w = 2.0 * sse_core::math::PI / sse_core::sheet::YR_JULIAN;
    assert_eq!(shelf_gain(30.0, w, 4.18e6, 50.0, 4000.0), 1.0);
    let shelf = shelf_gain(30.0, w, 4.18e6, 50.0, 10.0);
    assert!(shelf > 1.3 && shelf < 3.0, "{shelf}");
}

#[test]
fn a_place_off_the_cold_coast_is_colder_than_across_its_basin() {
    let cs = base_settings();
    let c = orbit(&cs, &earth(), 4500.0);
    // Late northern winter, 52.5° N: off the boundary (west) coast against
    // the far side of a 4000 km basin. (Further north the fixture's winter
    // sea is ice on both coasts, its water at the freezing point.)
    let g = c.ocean.as_ref().unwrap();
    let width = g.at(&g.boundary_m, 52.5);
    let west = boundary_weight(0.0, 4.0e6, width);
    let east = boundary_weight(3.9e6, 4.0e6, width);
    let p = Some(0.9);
    let cold = c.sea_place(52.5, west, 3000.0, p).unwrap().sea_k;
    let warm = c.sea_place(52.5, east, 3000.0, p).unwrap().sea_k;
    assert!(warm > cold + 5.0, "east {warm:.1} K, west {cold:.1} K");
    // And a shallow shelf beside the deep sea is colder in winter.
    let shelf = c.sea_place(52.5, east, 15.0, p).unwrap().sea_k;
    assert!(shelf < warm - 0.5, "shelf {shelf:.1} K, deep {warm:.1} K");
}

#[test]
fn ice_covered_seas_trade_no_heat_by_their_ice() {
    // Under its ice the sea sits at its freezing point, so the currents
    // between two frozen bands carry nothing: the polar caps get no gyre
    // heat from water colder than water can be. Absolute: a hundredth of a
    // petawatt into either cap (the Arctic's measured inflow through Fram
    // Strait and the Barents Sea is about 0.1 PW at 70 to 80° N, far
    // equatorward of 85°).
    let cs = base_settings();
    for c in [earth(), world("Earth")] {
        let cl = orbit(&cs, &c, 4500.0);
        let g = cl.ocean.as_ref().unwrap();
        assert_eq!(g.water_k(&[200.0, 300.0]), vec![g.freeze_k, 300.0]);
        for lat in [85.0, -85.0] {
            let k = g
                .lat_deg
                .iter()
                .position(|l| (*l - lat).abs() < 1e-9)
                .unwrap();
            let h = year_heat(&cl, k);
            assert!(h.abs() < 0.01e15, "{lat}°: {:.3} PW", h / 1e15);
        }
    }
}
