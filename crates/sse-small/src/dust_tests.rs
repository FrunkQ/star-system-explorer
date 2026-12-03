//! TX3 checks: the Solar System's measured reservoirs against Earth's
//! measured dust infall, and the mechanism switched by physical state.

use crate::dust::{dust, sol_reservoirs, Planet};
use crate::{Host, Settings};

fn sun() -> Host {
    Host {
        luminosity_lsun: 1.0,
        mass_msun: 1.0,
        age_myr: 4570.0,
    }
}

fn giants() -> Vec<Planet> {
    // NSSDC planetary fact sheets: semi-major axis, mass, mean radius.
    vec![
        Planet {
            name: "Earth".into(),
            a_au: 1.0,
            mass_kg: 5.97e24,
            radius_m: 6.371e6,
        },
        Planet {
            name: "Jupiter".into(),
            a_au: 5.20,
            mass_kg: 1.898e27,
            radius_m: 6.9911e7,
        },
        Planet {
            name: "Saturn".into(),
            a_au: 9.54,
            mass_kg: 5.683e26,
            radius_m: 5.8232e7,
        },
        Planet {
            name: "Neptune".into(),
            a_au: 30.07,
            mass_kg: 1.024e26,
            radius_m: 2.4622e7,
        },
    ]
}

const DAY: f64 = 86_400.0;

#[test]
fn earth_infall_is_within_a_few_of_measured() {
    let s = Settings::default();
    let d = dust(&sol_reservoirs(&s), &giants(), &sun(), &s).expect("the Sun has dust");
    let (flux, speed) = d.on_world(1.0, 11_186.0).expect("1 AU is in range");
    let r = 6.371e6_f64;
    let t_day = flux * 4.0 * sse_core::math::PI * r * r * DAY / 1000.0;
    eprintln!(
        "Earth: {t_day:.1} t/day at {:.1} km/s; {:?}",
        speed / 1000.0,
        d.why
    );
    for x in &d.sources {
        eprintln!("  {} {:.1} kg/s", x.name, x.kg_s);
    }
    // Carrillo-Sánchez et al. 2016: 43 ± 14 t/day; within a factor of three.
    assert!(t_day > 43.0 / 3.0 && t_day < 43.0 * 3.0, "{t_day} t/day");
    // Absolute: the dust must reach Earth at all, from somewhere.
    assert!(t_day > 1.0, "{t_day}");
    // Entry speeds: most Jupiter-family grains enter below 15 km/s
    // (Nesvorný et al. 2011); never below escape speed.
    assert!(speed > 11_186.0 && speed < 25_000.0, "{speed}");
    // Comets give most of it, as measured (80 ± 17%, Carrillo-Sánchez 2016).
    let p = d
        .profile
        .iter()
        .min_by(|a, b| {
            (a.r_au - 1.0)
                .abs()
                .partial_cmp(&(b.r_au - 1.0).abs())
                .unwrap()
        })
        .unwrap();
    let comets: f64 = d
        .sources
        .iter()
        .zip(&p.shares)
        .filter(|(x, _)| x.kind == "comets")
        .map(|(_, s)| s)
        .sum();
    assert!(comets > 0.5, "comet share {comets}");
}

#[test]
fn no_flinging_planet_no_comets() {
    let s = Settings::default();
    let small: Vec<Planet> = giants().into_iter().filter(|p| p.name == "Earth").collect();
    let d = dust(&sol_reservoirs(&s), &small, &sun(), &s).expect("belts still grind");
    assert!(d.sources.iter().all(|x| x.kind != "comets"));
    assert!(
        d.why
            .iter()
            .any(|w| w.contains("no planet is heavy enough")),
        "{:?}",
        d.why
    );
}

#[test]
fn a_brighter_star_pushes_grains_harder() {
    let s = Settings::default();
    let lum = |l: f64| {
        let h = Host {
            luminosity_lsun: l,
            ..sun()
        };
        dust(&sol_reservoirs(&s), &giants(), &h, &s).unwrap().beta
    };
    assert!((lum(4.0) / lum(1.0) - 4.0).abs() < 1e-9);
}

#[test]
fn without_dust_numbers_there_is_no_fact() {
    let s = Settings {
        dust: None,
        ..Settings::default()
    };
    assert!(dust(&[], &giants(), &sun(), &s).is_none());
}

fn block(id: &str, inputs: &[f64]) -> f64 {
    sse_physics::run(id, inputs).unwrap_or_else(|e| panic!("{id}: {e}"))[0]
}

#[test]
fn the_blocks_say_what_their_sources_say() {
    let (l_sun, m_sun) = (3.828e26, 1.988_409_87e30);
    // Burns et al. 1979 eq. 19 in cgs, β = 5.7e-5 Q / (ρ s), is 0.0023 for a
    // 100 µm rock grain round the Sun.
    let b = block(
        "sse.dust.radiation_beta",
        &[l_sun, m_sun, 1e-4, 2500.0, 1.0],
    );
    assert!((b / 0.00228 - 1.0).abs() < 0.02, "{b}");
    // Benz and Asphaug's basalt at 5 km/s is weakest, a few million erg/g
    // (a few hundred J/kg), for a body a few hundred metres across (their
    // fig. 7): stronger both smaller and larger.
    let f = Settings::default().dust.expect("dust numbers").rocky_fit;
    let q = |d: f64| {
        block(
            "sse.dust.disruption_threshold",
            &[d, 2700.0, f[0], f[1], f[2], f[3]],
        )
    };
    assert!(q(300.0) > 200.0 && q(300.0) < 600.0, "{}", q(300.0));
    assert!(q(30.0) > q(300.0) && q(3000.0) > q(300.0));
    // A grain is broken by its own kind at least; far more often at speed.
    assert_eq!(block("sse.dust.collision_boost", &[10.0, 400.0, 3.5]), 1.0);
    assert!(block("sse.dust.collision_boost", &[5000.0, 400.0, 3.5]) > 10.0);
    // A round, flat grain orbit meets a round orbit at rest.
    assert_eq!(
        block("sse.dust.encounter_speed", &[29_780.0, 0.0, 0.0]),
        0.0
    );
}
