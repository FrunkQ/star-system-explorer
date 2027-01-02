//! TX2c: how lumpy a small world is, against the shapes spacecraft measured.

use crate::scenario::fixtures;
use crate::{envelope, lumps_m, settings, Body, M_EARTH_KG};

const R_EARTH_KM: f64 = 6371.0;

/// A cold, airless world with only its size and weight set: what it is made
/// of is read from its density.
fn bare(km: f64, kg: f64) -> Body {
    let mut b = fixtures()
        .into_iter()
        .find(|f| f.body.label == "Miranda")
        .expect("a fixture")
        .body;
    b.radius_earth = km / R_EARTH_KM;
    b.mass_earth = kg / M_EARTH_KG;
    b.water_fraction = 0.0;
    b.water_from_density = true;
    b
}

/// Typical lumps, km.
fn lumps(km: f64, kg: f64) -> f64 {
    lumps_m(&bare(km, kg)) / 1000.0
}

/// Nothing here was fitted: the strengths are the small bodies' own.
#[test]
fn lumps_are_as_tall_as_spacecraft_measured() {
    // (world, radius km, mass kg, lumps at least, at most, km).
    let worlds = [
        // Typical height about its best ellipsoid 0.66 km (Nimmo et al.
        // 2011); the ellipsoid itself is 3.4 km off a fluid's (Dermott and
        // Thomas 1988).
        ("Mimas", 198.2, 3.75e19, 0.6, 2.0),
        // 0.45 km about its best ellipsoid (Nimmo et al. 2011).
        ("Enceladus", 252.1, 1.08e20, 0.3, 1.2),
        // About 10 km at most, coronae and cliffs included (Thomas 1988).
        ("Miranda", 235.8, 6.59e19, 0.3, 2.0),
        // 1.2 km about its best ellipsoid, craters included.
        ("Tethys", 531.0, 6.17e20, 0.0, 1.2),
        // 360 by 266 by 205 km: its ends stand 45 km out and its sides 32 in.
        ("Hyperion", 135.0, 5.62e18, 12.0, 20.0),
        // 19 km above to 22 below its best ellipsoid (Jaumann et al. 2012).
        ("Vesta", 262.7, 2.59e20, 4.0, 10.0),
    ];
    for (name, km, kg, least, most) in worlds {
        let h = lumps(km, kg);
        eprintln!("{name}: {h:.2} km typical, {:.1} km tallest", 2.5 * h);
        assert!((least..most).contains(&h), "{name}: {h} km");
    }
    // Known to miss: Proteus, a little too smooth (its ice is colder and
    // stronger than the sheet's), and Phoebe, twice too rough (it was hot
    // and round once). Logged in the fudge register, not tuned.
    for (name, km, kg) in [("Proteus", 210.0, 4.4e19), ("Phoebe", 106.5, 8.29e18)] {
        let h = lumps(km, kg);
        eprintln!("{name}: {h:.2} km typical, {:.1} km tallest", 2.5 * h);
    }
}

/// A world that grows loses its lumps little by little: no size at which
/// they jump, neither where its middle gives way nor where it counts round.
#[test]
fn lumps_fade_with_no_step() {
    for density in [1000.0, 1500.0, 3300.0] {
        let at = |km: f64| {
            let r = km * 1000.0;
            lumps(km, density * 4.0 / 3.0 * sse_core::math::PI * r * r * r) / km
        };
        let (mut km, mut last) = (20.0, at(20.0));
        while km < 2000.0 {
            km *= 1.01;
            let now = at(km);
            assert!(now <= last * (1.0 + 1e-12), "{density} {km}");
            assert!(now > last * 0.95, "{density} {km}: {last} to {now}");
            last = now;
        }
        assert!(last < 1e-3, "{density}: {last} of its radius at 2000 km");
    }
}

/// The ground drawn: Mimas an egg, Hyperion a sponge, and big worlds as they
/// were.
#[test]
fn the_ground_wears_the_lumps() {
    let s = settings();
    let seed = sse_core::draw::Seed::from_text("lumps");
    let reach = |b: &Body| {
        let e = envelope(&s, b);
        let g = crate::sketch::sketch(&s, &e, &seed, crate::SurveyState::Surveyed);
        let (lo, hi) = g.height_m.iter().fold((f64::MAX, f64::MIN), |(a, b), h| {
            (a.min(*h as f64), b.max(*h as f64))
        });
        (e.regime_now, lo / 1000.0, hi / 1000.0)
    };
    let (regime, lo, hi) = reach(&bare(198.2, 3.75e19));
    eprintln!("Mimas, {regime}: {lo:.1} to {hi:.1} km");
    // It was drawn from about 60 km down to 60 km up.
    assert!(lo > -8.0 && hi < 8.0, "{lo} {hi}");
    let (regime, lo, hi) = reach(&bare(135.0, 5.62e18));
    eprintln!("Hyperion, {regime}: {lo:.1} to {hi:.1} km");
    assert!(lo < -25.0 && hi > 25.0, "{lo} {hi}");
    for f in fixtures() {
        if f.body.label == "Earth" || f.body.label == "Moon" || f.body.label == "Mars" {
            let e = envelope(&s, &f.body);
            let own = s.regimes[&e.regime_now].relief_m;
            assert!(e.lumps_m < 0.5 * own, "{}", f.body.label);
        }
    }
}
