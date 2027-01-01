//! TS2: seas and lakes that are landforms are the climate's open liquid.
use super::*;
use crate::kept::{BroadMap, LandAsk};
use sse_core::draw::Seed;

fn body(name: &str) -> Body {
    let all = crate::scenario::fixtures().into_iter();
    all.map(|f| f.body).find(|b| b.label == name).unwrap()
}

fn mix(gases: &[(&str, f64)]) -> Option<BTreeMap<String, f64>> {
    Some(gases.iter().map(|(g, x)| (g.to_string(), *x)).collect())
}

/// A world's climate facts under an air, as every reader builds them.
fn facts(b: &Body, seed: &Seed, gases: Option<BTreeMap<String, f64>>) -> (Extra, Conditions) {
    let s = crate::detail::orbit_settings(&crate::scenario::settings());
    let env = crate::envelope(&s, b);
    // The fixture says no star: Titan's own sunlight, nine and a half times as far out as Earth.
    let given = Extra {
        gases,
        flux_w_m2: (b.label == "Titan").then_some(14.8),
        ..Default::default()
    };
    let run = || crate::kept::plates(&s.plates, &env, seed, b.age_gyr);
    let x = land_extra(
        &s,
        &env,
        seed,
        b.oceans,
        b.age_gyr * crate::GYR_S,
        &given,
        &run,
        None,
    );
    let c = conditions(&s, b, &env, &x).0;
    (x, c)
}

#[test]
fn a_landform_sea_is_the_climates_open_liquid() {
    let seed = Seed::from_text("sse4-landform-seas");
    let titan = body("Titan");
    let air = [("n2", 0.9435), ("ch4", 0.0565)];
    let (x, c) = facts(&titan, &seed, mix(&air));
    assert_eq!(c.liquid.as_deref(), Some("methane"));
    // Hayes 2016: about 1.1% of Titan, nearly all of it in the north.
    assert!(
        (0.004..0.03).contains(&c.ocean_fraction),
        "{}",
        c.ocean_fraction
    );
    let sea: Vec<f64> = c.land_by_lat.iter().map(|l| 1.0 - l).collect();
    let (south, north) = sea.split_at(sea.len() / 2);
    assert!(north.iter().sum::<f64>() > 3.0 * south.iter().sum::<f64>());
    // The strips hold the whole share, and the map its places read holds the same seas.
    let s = crate::detail::orbit_settings(&crate::scenario::settings());
    let env = crate::envelope(&s, &titan);
    let ask = LandAsk::new(&s, &env, &seed, titan.age_gyr, titan.oceans, None);
    let map = BroadMap::of(&ask).unwrap();
    let n = 40_000;
    let wet = (0..n).filter(|&i| {
        let z = (i as f64 + 0.5) / n as f64 * 2.0 - 1.0;
        let r = m::sqrt(1.0 - z * z);
        let turn = 2.399_963_229_728_653 * i as f64;
        map.ground([r * m::cos(turn), r * m::sin(turn), z]).1
    });
    let seen = wet.count() as f64 / n as f64;
    // Lakes that overlap are counted once by a map, and twice by the strips.
    assert!(
        seen > 0.6 * c.ocean_fraction && seen < 1.1 * c.ocean_fraction,
        "{seen} on the map, {} in the climate",
        c.ocean_fraction
    );
    // Methane rains, a little: millimetres to centimetres a year, as slowly as faint sunlight can lift it.
    let w = world_climate(&s, &titan, &env, &x, titan.age_gyr * 1000.0).climate;
    let most = w.precip_m_yr.iter().fold(0.0f64, |a, b| a.max(*b));
    assert!((0.0005..0.05).contains(&most), "{most} m a year");
    // An air with nothing in it that is liquid there leaves the climate dry, whatever the ground is painted with.
    let (_, dry) = facts(&titan, &seed, mix(&[("n2", 1.0)]));
    assert_eq!((dry.liquid, dry.ocean_fraction), (None, 0.0));
    let (_, tar) = facts(&body("Carbon world"), &seed, None);
    assert_eq!((tar.liquid, tar.ocean_fraction), (None, 0.0));
    // A world with a sea on record keeps that one.
    let earth = body("Earth");
    let env = crate::envelope(&s, &earth);
    let none = LandformSeas::of(&s, &env, &seed, earth.oceans, earth.age_gyr * crate::GYR_S);
    assert_eq!(none, LandformSeas::default());
}
