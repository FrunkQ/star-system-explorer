//! W10 part 1: the 10 m wind held to what each world's heat engine can keep
//! up against the ground's drag.
use crate::water_tests::world;
use crate::*;

fn speeds(label: &str) -> (Vec<f64>, f64) {
    let cs = base_settings();
    let cl = orbit(&cs, &world(label), 4500.0);
    let v: Vec<f64> = cl.lat_deg.iter().map(|l| cl.speed10_at(*l)).collect();
    let k = wind::drag_scale(&cs, &cl, &cl.wind10_m_s, &cl.gust_m_s);
    (v, k)
}

fn max(v: &[f64]) -> f64 {
    v.iter().copied().fold(0.0, f64::max)
}

/// Venera 9 and 10 measured 0.4 to 1.3 m/s at the ground (Avduevsky et al.
/// 1977); Huygens under 0.2 m/s at its landing and Titan's prevailing winds
/// typically 0.5 m/s, never above 1 (Lorenz 2006; Lorenz 2021). Before the
/// drag balance the 10 m wind read 9 to 36 m/s on Venus and 4 to 18 on Titan.
#[test]
fn thick_air_is_calm_at_the_ground() {
    let (venus, _) = speeds("Venus");
    let (titan, _) = speeds("Titan");
    assert!(max(&venus) < 1.5, "Venus {venus:?}");
    assert!(max(&titan) < 1.5, "Titan {titan:?}");
    assert!(max(&venus) > 0.1 && max(&titan) > 0.1, "still a wind");
}

/// Mars's thin air: the engine could drive more than the circulation does,
/// so the circulation's own wind stands; Earth's storm tracks stay windy.
/// Mars's bound was 12 m/s (no source); raised to 15 in EW0 with Alex's yes
/// (15 Dec 2026), when the prevailing wind lost an unsourced 0.4 and Mars's
/// winter storm belt reached 12.6 m/s.
#[test]
fn thin_air_keeps_its_circulations_wind() {
    let (mars, k_mars) = speeds("Mars");
    assert_eq!(k_mars, 1.0);
    assert!(max(&mars) > 4.0 && max(&mars) < 15.0, "Mars {mars:?}");
    let (earth, k_earth) = speeds("Earth");
    assert!(k_earth > 0.7 && k_earth <= 1.0, "Earth's factor {k_earth}");
    assert!(max(&earth) > 5.0, "Earth {earth:?}");
}
