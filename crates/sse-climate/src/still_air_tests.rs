//! SA1: the chill of still air, and the time air takes to forget the ground it came from.

use super::*;
use crate::tests::world;
use crate::{base_settings, orbit};

/// The ground's chill, K, on dark ground at `t` K under a sky that gives back `glow`, air of density `rho` and wind `u`.
fn chill(t: f64, glow: f64, rho: f64, u: f64) -> f64 {
    let x = [t, glow, 0.0, 0.0, rho, 1005.0, 0.0034, u, 9.81, 10.0, 310.0];
    sse_physics::run("sse.climate.still_air", &x).expect("the block")[0]
}

/// The two trades that fill the ground's loss, W/m²: the answer must balance the heat it was worked out from.
#[test]
fn the_chill_pays_for_the_heat_the_ground_loses() {
    let sigma = 5.670_374_419e-8;
    for (t, e, rho, u) in [
        (250.0, 0.6, 1.4, 1.5),
        (250.0, 0.6, 1.4, 6.0),
        (95.0, 0.8, 5.0, 0.5),
    ] {
        let gap = chill(t, e, rho, u) / e;
        let h = rho * 1005.0 * 0.0034 * u;
        let wind = h * gap / (1.0 + 10.0 * 9.81 * 10.0 * gap / (t * u * u));
        let sky = 4.0 * sigma * t * t * t * e * (2.0 - e) * gap;
        let lost = (1.0 - e) * sigma * t * t * t * t;
        assert!(
            (wind + sky - lost).abs() < 1e-6 * lost,
            "{t} K, {u} m/s: {} of {lost}",
            wind + sky
        );
    }
}

#[test]
fn calm_ground_is_colder_than_windy_and_a_full_sky_leaves_none() {
    let (calm, windy) = (chill(250.0, 0.6, 1.4, 1.0), chill(250.0, 0.6, 1.4, 10.0));
    eprintln!("chill at 250 K: calm {calm:.1} K, windy {windy:.1} K");
    assert!(calm > 3.0 * windy && windy > 0.0);
    // A sky that glows next to nothing leaves the ground the only thing with a temperature. One that gives all back:
    // nothing is lost.
    assert!(chill(250.0, 1e-6, 1.4, 0.1) < 1e-3);
    assert_eq!(chill(250.0, 1.0, 1.4, 2.0), 0.0);
}

/// Dark far-north winters are where still air bites; summers and the tropics hardly feel it.
#[test]
fn still_air_chills_dark_winter_land() {
    let cl = orbit(&base_settings(), &crate::land_sea_tests::earth(), 4500.0);
    let most = |lat: f64| {
        cl.seasons
            .iter()
            .map(|s| cl.lerp(&s.chill_land_k, lat))
            .fold(0.0, f64::max)
    };
    let least = |lat: f64| {
        cl.seasons
            .iter()
            .map(|s| cl.lerp(&s.chill_land_k, lat))
            .fold(f64::MAX, f64::min)
    };
    eprintln!(
        "most {:.1} K at 65 N, {:.1} at the equator; least {:.1} at 65 N",
        most(65.0),
        most(0.0),
        least(65.0)
    );
    assert!(most(65.0) > 4.0 && most(65.0) < 25.0);
    assert!(least(65.0) < 0.5 && most(0.0) < 1.0);
}

/// Too little air to glow, a sky that gives all back, or (Titan) no warmer air anywhere for the wind to bring.
#[test]
fn worlds_with_little_air_or_a_thick_sky_have_no_still_chill() {
    for label in ["Moon", "Mars", "Venus", "Titan"] {
        let cl = orbit(&base_settings(), &world(label), 4500.0);
        let most = cl
            .seasons
            .iter()
            .flat_map(|s| &s.chill_land_k)
            .fold(0.0_f64, |a, b| a.max(*b));
        eprintln!("{label}: {most:.3} K");
        assert!(most < 0.5, "{label}: {most}");
    }
}

/// Earth's air takes two to three days to forget the ground behind it, as cold air over a warm sea is seen to do in two
/// to three; a thicker air remembers longer.
#[test]
fn air_remembers_for_as_long_as_its_own_heat_lasts() {
    let cs = base_settings();
    let of = |w: &Conditions| {
        let cl = orbit(&cs, w, 4500.0);
        air_remade_s(&cs, w, &cl.circulation) / 86_400.0
    };
    let days = |label: &str| of(&world(label));
    let (earth, mars, titan) = (days("Earth"), days("Mars"), days("Titan"));
    eprintln!("days: Earth {earth:.2}, Mars {mars:.2}, Titan {titan:.1}");
    assert!((1.5..3.5).contains(&earth));
    // A sea gives off vapour, which carries heat to the air as well: with its sea gone, Earth's air remembers longer.
    let mut dry = crate::land_sea_tests::earth();
    let wet = of(&dry);
    dry.liquid = None;
    let dry = of(&dry);
    eprintln!("days: Earth by its belts {wet:.2}, dry {dry:.2}");
    assert!(dry > 1.3 * wet, "{dry} {wet}");
    // Mars's thin air hardly trades glow with its ground, so only the wind remakes it.
    assert!(mars > earth && titan > 10.0 * earth);
}
