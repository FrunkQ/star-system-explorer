// AS2: sound in a gas, against measured and published figures.
use super::*;
use crate::scenario::settings;

fn world(name: &str) -> Conditions {
    crate::scenario::fixtures()
        .into_iter()
        .find(|f| f.conditions.label == name)
        .expect("fixture")
        .conditions
}

fn air(name: &str, t_k: f64, bar: f64, gases: &[(&str, f64)]) -> SoundAir {
    let mut c = world(name);
    c.liquid = None;
    c.pressure_bar = bar;
    c.gases = gases.iter().map(|(g, x)| (g.to_string(), *x)).collect();
    sound_air(&settings(), &c, t_k).expect("air carries sound")
}

fn near(a: &SoundAir, hz: f64) -> &SoundBand {
    a.bands
        .iter()
        .min_by(|p, q| (p.hz - hz).abs().total_cmp(&(q.hz - hz).abs()))
        .unwrap()
}

/// Decibels a kilometre.
fn db_km(b: &SoundBand) -> f64 {
    b.loss_per_m * 20.0 / std::f64::consts::LN_10 * 1000.0
}

/// ISO 9613-1's own formula, dB/km, at one atmosphere (`h`: percent by moles of vapour).
fn iso_db_km(f: f64, t: f64, h: f64) -> f64 {
    let r = t / 293.15;
    let oxygen = 24.0 + 4.04e4 * h * (0.02 + h) / (0.391 + h);
    let wet = m::exp(-4.17 * (m::pow(r, -1.0 / 3.0) - 1.0));
    let nitrogen = (9.0 + 280.0 * h * wet) / m::sqrt(r);
    let lag = 0.01275 * m::exp(-2239.1 / t) / (oxygen + f * f / oxygen)
        + 0.1068 * m::exp(-3352.0 / t) / (nitrogen + f * f / nitrogen);
    8686.0 * f * f * (1.84e-11 * m::sqrt(r) + m::pow(r, -2.5) * lag)
}

#[test]
fn earths_air_matches_the_iso_standard() {
    // 20 °C, 1.17 % water vapour (half of what the air could hold).
    let a = air(
        "Earth",
        293.15,
        1.01325,
        &[
            ("n2", 0.772),
            ("o2", 0.2071),
            ("ar", 0.0092),
            ("co2", 0.0004),
            ("h2o", 0.0117),
        ],
    );
    let v = near(&a, 1000.0).speed_m_s;
    assert!((v - 343.9).abs() < 1.0, "speed {v}");
    for hz in [125.0, 250.0, 500.0, 1000.0, 2000.0, 4000.0, 8000.0] {
        let b = near(&a, hz);
        let (got, want) = (db_km(b), iso_db_km(b.hz, 293.15, 1.17));
        assert!(
            (got / want - 1.0).abs() < 0.12,
            "{hz} Hz: {got} against {want} dB/km"
        );
    }
    assert!(a.estimated.is_empty(), "{:?}", a.estimated);
}

#[test]
fn mars_swallows_sound_and_hurries_high_notes() {
    // Dry air at 740 Pa: Bass and Chambers 2001 give about 0.03 (200 K) to 0.1 (300 K) nepers
    // a metre at 500 Hz.
    let dry = [("co2", 0.951), ("n2", 0.028), ("ar", 0.021)];
    let cold = near(&air("Mars", 200.0, 0.0074, &dry), 500.0).loss_per_m;
    let warm = near(&air("Mars", 300.0, 0.0074, &dry), 500.0).loss_per_m;
    assert!((0.02..0.05).contains(&cold), "200 K: {cold}");
    assert!((0.07..0.18).contains(&warm), "300 K: {warm}");
    // Maurice et al. 2022: about 240 m/s below 240 Hz, 250 m/s above; Gillier et al. 2024:
    // 228 to 272 m/s low and 235 to 285 m/s high between 200 and 300 K.
    let a = air("Mars", 240.0, 0.0074, &dry);
    let (low, high) = (a.bands[0].speed_m_s, a.bands.last().unwrap().speed_m_s);
    assert!((240.0..252.0).contains(&low), "low {low}");
    assert!((250.0..258.0).contains(&high), "high {high}");
    assert!((5.0..12.0).contains(&(high - low)), "step {}", high - low);
}

#[test]
fn a_trace_of_water_wakes_carbon_dioxide_sooner() {
    let dry = air("Mars", 240.0, 0.0074, &[("co2", 0.95), ("n2", 0.05)]);
    let damp = air(
        "Mars",
        240.0,
        0.0074,
        &[("co2", 0.9498), ("n2", 0.05), ("h2o", 0.0002)],
    );
    assert!(near(&damp, 500.0).loss_per_m > 1.4 * near(&dry, 500.0).loss_per_m);
}

#[test]
fn venus_titan_and_jupiter_run_at_their_published_speeds() {
    let s = settings();
    // Petculescu and Lueptow 2007; Titan by Huygens (Zarnecki et al. 2006: 194 m/s at 1.47 bar).
    for (name, lo, hi) in [
        ("Venus", 400.0, 420.0),
        ("Titan", 190.0, 202.0),
        ("Jupiter", 850.0, 1000.0),
    ] {
        let c = world(name);
        let a = sound_air(&s, &c, c.t_surface_k).unwrap();
        let v = near(&a, 1000.0).speed_m_s;
        assert!((lo..hi).contains(&v), "{name}: {v}");
    }
}

#[test]
fn a_shout_carries_far_on_titan_and_dies_on_mars() {
    let s = settings();
    let reach = |name: &str| {
        let c = world(name);
        sound_air(&s, &c, c.t_surface_k)
            .unwrap()
            .voice
            .shout_reach_m
    };
    let (mars, earth, titan) = (reach("Mars"), reach("Earth"), reach("Titan"));
    assert!((2.0..20.0).contains(&mars), "Mars {mars}");
    assert!((200.0..1000.0).contains(&earth), "Earth {earth}");
    assert!(titan > 3.0 * earth, "Titan {titan} against Earth {earth}");
}

#[test]
fn a_voice_rises_in_light_air_and_sinks_in_heavy() {
    let s = settings();
    let voice = |name: &str| {
        let c = world(name);
        sound_air(&s, &c, c.t_surface_k).unwrap().voice
    };
    let (earth, mars, venus, jupiter) = (
        voice("Earth"),
        voice("Mars"),
        voice("Venus"),
        voice("Jupiter"),
    );
    assert!(
        (480.0..520.0).contains(&earth.tract_hz),
        "{}",
        earth.tract_hz
    );
    assert!(mars.tract_hz < 0.75 * earth.tract_hz);
    assert!(jupiter.tract_hz > 2.4 * earth.tract_hz);
    assert!((0.85..0.95).contains(&(venus.fold_share / earth.fold_share)));
    assert!((mars.fold_share / earth.fold_share - 1.0).abs() < 0.01);
}

#[test]
fn the_worlds_own_sea_wets_its_air() {
    let s = settings();
    let c = world("Earth");
    let wet = moist_gases(&s, &c, 288.0)["h2o"];
    assert!((0.005..0.02).contains(&wet), "{wet}");
    assert!(moist_gases(&s, &c, 250.0)["h2o"] < 0.2 * wet);
    assert!(!moist_gases(&s, &world("Mars"), 210.0).contains_key("ch4"));
}

#[test]
fn no_air_no_sound() {
    let c = world("Moon");
    assert!(sound_air(&settings(), &c, c.t_surface_k).is_none());
}

#[test]
fn a_changed_block_changes_the_air() {
    // The laws run are the ones in force, not a copy: loss grows with pitch squared at the top.
    let a = air("Mars", 240.0, 0.0074, &[("ar", 1.0)]);
    let (p, q) = (near(&a, 4000.0), near(&a, 8000.0));
    assert!((q.loss_per_m / p.loss_per_m - 4.0).abs() < 1e-6);
    assert!(
        (p.speed_m_s / q.speed_m_s - 1.0).abs() < 1e-12,
        "one-atom gas: one speed"
    );
}
