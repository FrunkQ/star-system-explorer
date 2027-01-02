//! The way down (WX7), against published falls and against what has to hold anywhere.

use crate::scenario;
use crate::way_down::{way_down, AirDown, Leaves, Matter, Way};
use crate::Conditions;
use sse_climate::settings::Substance;
use sse_core::math as m;

fn substance(c: &sse_climate::ClimateSettings, gas: &str) -> Substance {
    c.substances.iter().find(|s| s.gas == gas).unwrap().clone()
}

/// A drop of `gas` down through an air of even lapse, K a metre, over ground at `t0` and `p0`.
#[allow(clippy::too_many_arguments)]
fn fall(c: &Conditions, gas: &str, rho: f64, t0: f64, p0: f64, lapse: f64, l: Leaves) -> Way {
    let s = scenario::settings();
    let sub = substance(&s.climate, gas);
    let matter = Matter::of(&sub, rho, s.falling.flake_fill);
    let h = sse_climate::conditions::R_GAS * t0 / (c.mean_molar_kg * c.gravity_m_s2);
    let at = move |z: f64| (t0 - lapse * z, p0 * m::exp(-z / h));
    let air = AirDown {
        climate: &s.climate,
        gases: &c.gases,
        molar_kg: c.mean_molar_kg,
        gravity_m_s2: c.gravity_m_s2,
        at: &at,
    };
    way_down(&matter, &air, &l).unwrap()
}

fn from(base_m: f64, drop_m: f64) -> Leaves {
    Leaves {
        top_m: base_m + 2000.0,
        base_m,
        floor_m: 0.0,
        drop_m,
        rate_m_s: 1.0 / 3.6e6,
        liquid: false,
    }
}

#[test]
fn the_smallest_drop_that_gets_down_is_the_published_one() {
    // Loftus and Wordsworth 2021 (arXiv 2102.09570), figures 1 and 2: on an Earth of 300 K and 75% damp air the smallest
    // drop to reach the ground leaves the cloud between a tenth of a millimetre and one across its radius, and the share
    // dried away climbs steeply toward it.
    let earth = scenario::fixture("Earth");
    let left = |radius_m: f64| {
        let l = Leaves {
            liquid: true,
            ..from(620.0, 2.0 * radius_m)
        };
        let w = fall(&earth, "h2o", 1000.0, 300.0, 101_325.0, 0.0097, l);
        (w.dries_m, w.rows.last().unwrap().left)
    };
    let (high, _) = left(0.1e-3);
    assert!(
        high.is_some_and(|z| (200.0..550.0).contains(&z)),
        "{high:?}"
    );
    let (dry, small) = left(0.3e-3);
    assert!(dry.is_none() && (0.3..0.8).contains(&small), "{small}");
    let (dry, big) = left(1.0e-3);
    assert!(dry.is_none() && big > 0.9, "{big}");
}

#[test]
fn a_big_methane_drop_reaches_titans_ground_much_smaller() {
    // The same paper, Table S1, after Graves et al. 2008: a drop of 4.75 mm radius at 8 km lands at 2.9 to 3.4 mm.
    // Ours is pure methane, without the nitrogen that dissolves in theirs and keeps it.
    let titan = scenario::fixture("Titan");
    let l = Leaves {
        liquid: true,
        ..from(8000.0, 9.5e-3)
    };
    let w = fall(&titan, "ch4", 450.0, 93.0, 1.467e5, 0.0009, l);
    let end = w.rows.last().unwrap();
    assert!(
        w.dries_m.is_none() && (0.004..0.0075).contains(&end.width_m),
        "{end:?}"
    );
    assert!((1.0..2.5).contains(&end.fall_m_s), "{end:?}");
}

#[test]
fn snow_melts_over_a_few_hundred_metres_and_falls_faster_as_rain() {
    let earth = scenario::fixture("Earth");
    let l = Leaves {
        top_m: 6000.0,
        ..from(500.0, 1.5e-3)
    };
    // 10 degrees at the ground: freezing at about 1.5 km, and weather radars see the melting a few hundred metres deep.
    let w = fall(&earth, "h2o", 1000.0, 283.15, 1.0e5, 0.0065, l);
    let (top, melts) = (w.rows[0], w.melts_m.unwrap());
    assert!((1450.0..1600.0).contains(&top.height_m), "{top:?}");
    assert!((100.0..500.0).contains(&(top.height_m - melts)), "{melts}");
    let end = w.rows.last().unwrap();
    assert!(top.flake > 0.99 && end.flake < 0.01);
    assert!(end.fall_m_s > 2.0 * top.fall_m_s && top.width_m > 2.0 * end.width_m);
    assert!(
        top.extinction_m > 5.0 * end.extinction_m,
        "snow hides more than its rain"
    );
    // Near freezing it is still snow on the ground a degree above, and rain four above.
    let at = |t: f64| {
        fall(&earth, "h2o", 1000.0, t, 1.0e5, 0.0065, from(300.0, 1.2e-3))
            .rows
            .last()
            .unwrap()
            .flake
    };
    assert!(at(272.0) > 0.99 && at(274.15) > 0.5 && at(277.2) < 0.01);
}

#[test]
fn what_falls_is_never_made_on_the_way() {
    let earth = scenario::fixture("Earth");
    for base in [400.0, 1500.0, 3000.0] {
        for mm in [0.3, 1.0, 3.0] {
            let w = fall(
                &earth,
                "h2o",
                1000.0,
                295.0,
                1.0e5,
                0.008,
                from(base, mm / 1000.0),
            );
            for p in w.rows.windows(2) {
                assert!(p[1].left <= p[0].left + 1e-12 && p[1].height_m < p[0].height_m);
                assert!(p[1].flake <= p[0].flake + 1e-12);
            }
            assert_eq!(w.dries_m.is_some(), w.rows.last().unwrap().left == 0.0);
        }
    }
}
