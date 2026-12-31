//! EV1: the wind over each belt's sea, and what it takes off it.

use crate::sea_air::{wind_over_sea, Laws, Seas};
use crate::tests::world;
use crate::*;

/// The year's mean wind over each band's sea and what leaves it (m/s, kg m⁻² s⁻¹), with the rain the climate gave.
fn year(cs: &ClimateSettings, c: &Conditions) -> Vec<(f64, f64, f64)> {
    let cl = orbit(cs, c, 4500.0);
    let liquid = ebm::liquid(cs, c).expect("a sea");
    let laws = Laws::take().expect("the blocks");
    let mut sum: Vec<(f64, f64, f64)> = cl.lat_deg.iter().map(|l| (*l, 0.0, 0.0)).collect();
    let each = 1.0 / cl.seasons.len() as f64;
    for s in &cl.seasons {
        let belt = ebm::overturning(cs, liquid, c, &s.lat_deg, &s.t_k);
        let seas = Seas {
            cs,
            c,
            liquid,
            spread: s.d_w_m2_k,
            lat: &s.lat_deg,
            t: &s.t_k,
            belt: &belt,
        };
        for (j, sea) in seas.bands(&laws).iter().enumerate() {
            let (e, wind) = seas.gives(&laws, sea, s.precip[j], s.evap[j]);
            sum[j].1 += wind * each;
            sum[j].2 += e * each;
        }
    }
    sum
}

/// The calm belt is not still: rain clouds stir it. Measured winds at 10 m over the sea (ERA5, 2001 to 2010, 5.6 degree
/// bands) are 5.2 to 5.5 m/s at the equator, 6.8 to 7.0 in the trades and 8.8 to 10.3 at 48 degrees.
#[test]
fn seas_are_as_windy_as_measured_near_the_equator() {
    let cs = base_settings();
    let y = year(&cs, &world("Earth"));
    let at = |lat: f64| y.iter().find(|b| (b.0 - lat).abs() < 0.1).unwrap().1;
    eprintln!(
        "sea wind: equator {:.1}, trades {:.1}, storm belts {:.1} {:.1}",
        at(2.5),
        at(17.5),
        at(47.5),
        at(-47.5)
    );
    for lat in [-2.5, 2.5] {
        assert!((4.5..6.5).contains(&at(lat)), "{lat}: {}", at(lat));
    }
    assert!(at(17.5) > at(2.5) && at(47.5) > at(17.5));
    // The storm belts blew at 13.4 until storms and drag set their steady wind (EV2).
    assert!((8.0..12.0).contains(&at(47.5)), "{}", at(47.5));
    assert!((6.0..9.0).contains(&at(17.5)), "{}", at(17.5));
}

/// EV2: how hard the wind belts blow along the ground follows from what storms bring them and what the ground's drag
/// takes. No wind is typed in: Earth's westerlies come out near 6 m/s and its trades near 4 (10.4 and 6.2 before), and
/// thin air or a smooth dry ground still holds each belt under its wind aloft.
#[test]
fn storms_and_drag_set_the_belts_wind() {
    let cs = base_settings();
    let circ = |name: &str| orbit(&cs, &world(name), 4500.0).circulation;
    let earth = circ("Earth");
    let (west, trade) = (earth.prevailing_wind(47.5), earth.prevailing_wind(17.5));
    eprintln!("westerly {west:.1}, trade {trade:.1}");
    assert!((5.0..8.0).contains(&west), "{west}");
    assert!((-6.0..-3.0).contains(&trade), "{trade}");
    for name in ["Earth", "Mars", "Titan"] {
        let c = circ(name);
        assert!(
            c.ground_hold.iter().all(|h| *h > 0.0 && *h <= 1.0),
            "{name} {:?}",
            c.ground_hold
        );
    }
}

/// Vapour leaves an Earth sea at about 1.1 to 1.2 thousandths of the wind's speed from a breeze to a gale (Large and
/// Pond 1982; Fairall et al. 2003), though waves double its drag; nothing here is fitted to it.
#[test]
fn a_sea_gives_vapour_as_measured_from_breeze_to_gale() {
    let (cs, c) = (base_settings(), world("Earth"));
    let laws = Laws::take().unwrap();
    for wind in [4.0, 8.0, 16.0] {
        let (u, ex) = wind_over_sea(&laws, &cs, &c, 0.0, 290.0, wind, 0.0);
        assert!((u - wind).abs() < 1e-9);
        let ce = 1.0e3 * ex / u;
        assert!((1.0..1.3).contains(&ce), "{wind} m/s: {ce}");
    }
}

/// Any liquid under any air: methane seas on Titan, and water under hydrogen, whose vapour is heavier than the air and so
/// lifts nothing.
#[test]
fn other_seas_and_other_airs_keep_their_heads() {
    let cs = base_settings();
    let mut deep = world("Earth");
    deep.gases = [("H2".to_string(), 1.0)].into_iter().collect();
    deep.mean_molar_kg = 0.002_016;
    for c in [world("Titan"), deep] {
        for (lat, wind, e) in year(&cs, &c) {
            assert!(
                wind.is_finite() && wind > 0.0 && wind < 40.0,
                "{} {lat}: {wind}",
                c.label
            );
            assert!(e.is_finite() && e >= 0.0, "{} {lat}: {e}", c.label);
        }
    }
}
